"""Store knowledge base and assistant preview (owner)."""

import io
import logging
from pathlib import PurePath

from fastapi import APIRouter, Depends, File, Form, Response, UploadFile, status
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.dependencies import get_store_for_user
from app.exceptions import AppException, BadRequestError, NotFoundError
from app.models import KbDocument, User
from app.models.knowledge import KB_KINDS
from app.schemas.knowledge import (
    KB_BODY_MAX,
    KbDocumentIn,
    KbDocumentOut,
    KnowledgeStatus,
    ReindexResult,
)
from app.schemas.search import PreviewRequest, SearchResponse
from app.services import indexing, search_service
from app.services.embeddings import get_embedder, label

logger = logging.getLogger(__name__)
router = APIRouter(tags=["knowledge"])

MAX_UPLOAD_BYTES = 2 * 1024 * 1024
UPLOAD_TYPES = {".txt", ".md", ".pdf"}


def _doc_for_user(db: Session, doc_id: int, user: User) -> KbDocument:
    doc = db.get(KbDocument, doc_id)
    if doc is None:
        raise NotFoundError("Document")
    get_store_for_user(db, doc.store_id, user)
    return doc


@router.get("/stores/{store_id}/knowledge", response_model=list[KbDocumentOut])
def list_documents(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[KbDocumentOut]:
    store = get_store_for_user(db, store_id, user)
    emb = get_embedder()
    docs = db.scalars(
        select(KbDocument).where(KbDocument.store_id == store.id).order_by(KbDocument.id)
    )
    return [indexing.document_out(db, d, emb) for d in docs]


@router.post(
    "/stores/{store_id}/knowledge",
    response_model=KbDocumentOut,
    status_code=status.HTTP_201_CREATED,
)
def create_document(
    store_id: int,
    data: KbDocumentIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> KbDocumentOut:
    store = get_store_for_user(db, store_id, user)
    doc = KbDocument(store_id=store.id, **data.model_dump())
    db.add(doc)
    db.commit()
    db.refresh(doc)
    indexing.save_document_index(db, doc)
    return indexing.document_out(db, doc)


def _extract_text(name: str, content: bytes) -> str:
    suffix = PurePath(name).suffix.lower()
    if suffix not in UPLOAD_TYPES:
        raise BadRequestError("Upload a .txt, .md or .pdf file", "FILE_TYPE")
    if suffix == ".pdf":
        try:
            reader = PdfReader(io.BytesIO(content))
            return "\n\n".join((page.extract_text() or "") for page in reader.pages)
        except (PdfReadError, ValueError, OSError) as exc:
            raise BadRequestError("This PDF could not be read", "FILE_TYPE") from exc
    return content.decode("utf-8-sig", errors="replace")


@router.post(
    "/stores/{store_id}/knowledge/upload",
    response_model=KbDocumentOut,
    status_code=status.HTTP_201_CREATED,
)
async def upload_document(
    store_id: int,
    file: UploadFile = File(...),
    kind: str = Form(default="other"),
    title: str | None = Form(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> KbDocumentOut:
    store = get_store_for_user(db, store_id, user)
    if kind not in KB_KINDS:
        raise BadRequestError(f"kind must be one of {', '.join(KB_KINDS)}", "VALIDATION_ERROR")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise BadRequestError("File is too large (max 2 MB)", "FILE_TOO_LARGE")
    filename = file.filename or "upload.txt"
    body = _extract_text(filename, content).replace("\x00", "").strip()
    if not body:
        raise BadRequestError("No text found in this file", "FILE_EMPTY")
    if len(body) > KB_BODY_MAX:
        raise BadRequestError("File text is too long (max 50 000 characters)", "FILE_TOO_LARGE")
    doc_title = (title or "").strip() or PurePath(filename).stem.replace("_", " ").strip()
    doc = KbDocument(
        store_id=store.id,
        title=(doc_title or "Uploaded document")[:150],
        kind=kind,
        body=body,
        source_filename=filename[:255],
        is_active=True,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    indexing.save_document_index(db, doc)
    return indexing.document_out(db, doc)


@router.get("/knowledge/{doc_id}", response_model=KbDocumentOut)
def get_document(
    doc_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> KbDocumentOut:
    return indexing.document_out(db, _doc_for_user(db, doc_id, user))


@router.put("/knowledge/{doc_id}", response_model=KbDocumentOut)
def update_document(
    doc_id: int,
    data: KbDocumentIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> KbDocumentOut:
    doc = _doc_for_user(db, doc_id, user)
    changed = doc.title != data.title or doc.body != data.body
    for key, value in data.model_dump().items():
        setattr(doc, key, value)
    db.commit()
    db.refresh(doc)
    if changed:
        indexing.save_document_index(db, doc)
    return indexing.document_out(db, doc)


@router.delete("/knowledge/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    doc_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    doc = _doc_for_user(db, doc_id, user)
    db.delete(doc)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/stores/{store_id}/knowledge/status", response_model=KnowledgeStatus)
def knowledge_status(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> KnowledgeStatus:
    return indexing.knowledge_status(db, get_store_for_user(db, store_id, user))


@router.post("/stores/{store_id}/knowledge/reindex", response_model=ReindexResult)
def reindex(
    store_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> ReindexResult:
    store = get_store_for_user(db, store_id, user)
    emb = get_embedder()
    try:
        items, chunks = indexing.reindex_store(db, store, emb)
    except Exception as exc:
        db.rollback()
        logger.warning("Reindex failed for store=%s", store.id)
        raise AppException(
            "The embedding service is unavailable; try again later", "EMBEDDINGS_UNAVAILABLE", 503
        ) from exc
    return ReindexResult(items=items, chunks=chunks, embedder=label(emb))


@router.post("/stores/{store_id}/assistant/preview", response_model=SearchResponse)
async def assistant_preview(
    store_id: int,
    data: PreviewRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SearchResponse:
    store = get_store_for_user(db, store_id, user)
    return await search_service.preview(db, store, data.query)
