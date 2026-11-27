import { useMemo, useRef, useState, type FormEvent } from 'react';
import { GuardrailPills } from '../../components/admin/GuardrailPills';
import { BlockedBanner, RelevanceView, relevanceFilterLine } from '../../components/admin/RelevanceView';
import { StoreTabs } from '../../components/admin/StoreTabs';
import { KnowledgeSources } from '../../components/kiosk/KnowledgeSources';
import { PageWrapper } from '../../components/layout/PageWrapper';
import { AnimatedInput } from '../../components/ui/AnimatedInput';
import { Badge } from '../../components/ui/Badge';
import { GlassCard } from '../../components/ui/GlassCard';
import { GradientButton } from '../../components/ui/GradientButton';
import { Empty, ErrorNote, Loading } from '../../components/ui/States';
import { Switch } from '../../components/ui/Switch';
import {
  useAssistantPreview, useDeleteKbDoc, useItems, useKnowledgeDocs, useKnowledgeStatus, useReindex, useSaveKbDoc, useUploadKbDoc,
} from '../../hooks/useAdmin';
import { guardrailsOf, KB_KINDS, KB_KIND_LABEL } from '../../lib/kiosk';
import { useStoreId } from '../../lib/useStoreId';
import { errorInfo, errorMessage } from '../../services/api';
import type { KbDocumentOut, KbKind, KnowledgeStatus } from '../../types';

export const MAX_BODY = 50_000;
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const ALLOWED = /\.(txt|md|pdf)$/i;

export const UPLOAD_ERRORS: Record<string, string> = {
  FILE_TYPE: 'Only .txt, .md or .pdf files can be uploaded.',
  FILE_TOO_LARGE: 'That file is larger than 2 MB. Please upload a smaller file or paste the text instead.',
  FILE_EMPTY: 'We couldn’t find any text in that file. If it is a scanned PDF, paste the text instead.',
};

export function statusLine(s: KnowledgeStatus): string {
  const { provider, model, semantic } = s.embedder;
  if (!semantic) return 'Search: hybrid — built-in offline embeddings. Add a VOYAGE_API_KEY for better meaning-based search.';
  const name = provider ? provider[0].toUpperCase() + provider.slice(1) : 'Embeddings';
  return `Search: hybrid — ${name} ${model}`;
}

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

interface Draft { id?: number; title: string; kind: KbKind; body: string; is_active: boolean; }
const NEW_DRAFT: Draft = { title: '', kind: 'faq', body: '', is_active: true };

export function KnowledgePage() {
  const id = useStoreId();
  const docs = useKnowledgeDocs(id);
  const status = useKnowledgeStatus(id);
  const items = useItems(id);
  const save = useSaveKbDoc(id);
  const del = useDeleteKbDoc(id);
  const upload = useUploadKbDoc(id);
  const reindex = useReindex(id);
  const preview = useAssistantPreview(id);

  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [uploadKind, setUploadKind] = useState<KbKind>('faq');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadDone, setUploadDone] = useState<string | null>(null);
  const [reindexMsg, setReindexMsg] = useState<string | null>(null);
  const [ask, setAsk] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const p = preview.data;
  const itemName = useMemo(() => new Map((items.data ?? []).map((m) => [m.id, m.name])), [items.data]);

  const openEditor = (d: Draft) => {
    setDraft(d);
    setDraftError(null);
    window.setTimeout(() => editorRef.current?.querySelector<HTMLInputElement>('input')?.focus(), 0);
  };

  const submitDraft = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    if (!draft.title.trim() || draft.title.length > 150) { setDraftError('Give the document a title (up to 150 characters).'); return; }
    if (!draft.body.trim()) { setDraftError('Write some text for the assistant to use.'); return; }
    if (draft.body.length > MAX_BODY) { setDraftError('The text is longer than 50,000 characters. Split it into two documents.'); return; }
    setDraftError(null);
    try {
      await save.mutateAsync({ id: draft.id, body: { title: draft.title.trim(), kind: draft.kind, body: draft.body, is_active: draft.is_active } });
      setDraft(null);
      void status.refetch();
    } catch (err) {
      setDraftError(errorMessage(err));
    }
  };

  const toggleActive = (d: KbDocumentOut, v: boolean) =>
    save.mutate({ id: d.id, body: { title: d.title, kind: d.kind, body: d.body, is_active: v } });

  const remove = async (docId: number) => {
    await del.mutateAsync(docId);
    setConfirmId(null);
    void status.refetch();
  };

  const submitUpload = async (e: FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setUploadDone(null);
    if (!file) { setUploadError('Choose a .txt, .md or .pdf file first.'); return; }
    if (!ALLOWED.test(file.name)) { setUploadError(UPLOAD_ERRORS.FILE_TYPE); return; }
    if (file.size > MAX_UPLOAD_BYTES) { setUploadError(UPLOAD_ERRORS.FILE_TOO_LARGE); return; }
    if (file.size === 0) { setUploadError(UPLOAD_ERRORS.FILE_EMPTY); return; }
    try {
      const doc = await upload.mutateAsync({ file, kind: uploadKind });
      setUploadDone(`Added “${doc.title}” (${doc.chunk_count} ${doc.chunk_count === 1 ? 'chunk' : 'chunks'}).`);
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
      void status.refetch();
    } catch (err) {
      const info = errorInfo(err);
      setUploadError((info.code && UPLOAD_ERRORS[info.code]) || info.detail);
    }
  };

  const runReindex = async () => {
    setReindexMsg(null);
    const r = await reindex.mutateAsync();
    setReindexMsg(`Reindexed ${r.items} ${r.items === 1 ? 'item' : 'items'} and ${r.chunks} ${r.chunks === 1 ? 'chunk' : 'chunks'} with ${r.embedder}.`);
    void status.refetch();
  };

  const submitAsk = (e: FormEvent) => {
    e.preventDefault();
    if (ask.trim()) preview.mutate(ask.trim());
  };

  const s = status.data;

  return (
    <PageWrapper
      title="Knowledge"
      subtitle="What the kiosk assistant can answer beyond the menu: timings, allergens, Jain options, payments, offer terms."
      actions={<GradientButton size="sm" onClick={() => openEditor({ ...NEW_DRAFT })}>+ New document</GradientButton>}
    >
      <StoreTabs storeId={id} />

      <GlassCard hover={false} className="flex flex-wrap items-center justify-between gap-3 p-4" data-testid="kb-status">
        {status.isPending && <Loading label="Checking the search index…" />}
        {status.isError && <ErrorNote error={status.error} onRetry={() => status.refetch()} />}
        {s && (
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={s.embedder.semantic ? 'good' : 'warn'}>{s.embedder.semantic ? 'Meaning-based' : 'Offline'}</Badge>
              <b className="min-w-0">{statusLine(s)}</b>
            </div>
            <span className="num text-sm text-muted">{`items indexed ${s.items_indexed}/${s.items_total} · chunks ${s.chunks_indexed}/${s.chunks_total}`}</span>
            {(() => {
              const line = relevanceFilterLine(s.relevance ?? (p?.relevance ? { provider: p.relevance.provider, model: p.relevance.model, tau: p.relevance.tau } : undefined));
              return <span className="text-sm font-bold" data-testid="relevance-filter">{line ?? 'Relevance filter: shown after you try the assistant'}</span>;
            })()}
          </div>
        )}
        <GradientButton size="sm" variant="ink" onClick={runReindex} disabled={reindex.isPending}>{reindex.isPending ? 'Reindexing…' : 'Reindex'}</GradientButton>
        {reindexMsg && <p className="w-full text-sm font-bold text-leaf" role="status">{reindexMsg}</p>}
        {reindex.isError && <div className="w-full"><ErrorNote error={reindex.error} /></div>}
      </GlassCard>

      {draft && (
        <div ref={editorRef}>
        <GlassCard hover={false} className="grid gap-4">
          <h2 className="text-xl">{draft.id ? 'Edit document' : 'New document'}</h2>
          <form className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" onSubmit={submitDraft} noValidate>
            {draftError && <p className="warn sm:col-span-2" role="alert">{draftError}</p>}
            <AnimatedInput label="Title" maxLength={150} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <div className="field">
              <label htmlFor="kbKind">Kind</label>
              <select id="kbKind" className="input" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as KbKind })}>
                {KB_KINDS.map((k) => <option key={k} value={k}>{KB_KIND_LABEL[k]}</option>)}
              </select>
            </div>
            <div className="field sm:col-span-2">
              <label htmlFor="kbBody">Text</label>
              <textarea
                id="kbBody"
                className="input min-h-[220px]"
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                aria-describedby="kbCount"
                placeholder={'We are open 11:00–23:00 every day. The kitchen closes at 22:45.\n\nWrite plain sentences. Blank lines separate topics.'}
              />
              <span id="kbCount" className={draft.body.length > MAX_BODY ? 'err' : 'hint'} data-testid="kb-count">
                {`${draft.body.length.toLocaleString('en-IN')} / ${MAX_BODY.toLocaleString('en-IN')} characters`}
              </span>
            </div>
            <label className="flex items-center gap-2 font-bold">
              <Switch checked={draft.is_active} label="Active" onChange={(v) => setDraft({ ...draft, is_active: v })} />Active
            </label>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <GradientButton type="submit" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save document'}</GradientButton>
              <GradientButton variant="ghost" onClick={() => setDraft(null)}>Cancel</GradientButton>
            </div>
          </form>
        </GlassCard>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <GlassCard hover={false} className="grid content-start gap-3">
          <h2 className="text-xl">Documents</h2>
          {docs.isPending && <Loading />}
          {docs.isError && <ErrorNote error={docs.error} onRetry={() => docs.refetch()} />}
          {docs.data?.length === 0 && (
            <Empty title="No documents yet"><span>Add opening hours, an allergen guide or your offer terms so the assistant can answer questions about them.</span></Empty>
          )}
          {!!docs.data?.length && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="max-sm:hidden">
                  <tr className="text-left text-muted">
                    <th className="py-2 pr-2">Title</th><th className="pr-2">Kind</th><th className="pr-2 text-right">Chunks</th>
                    <th className="pr-2">Active</th><th className="hidden pr-2 sm:table-cell">Updated</th><th><span className="sr">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {docs.data.map((d) => (
                    <DocRow
                      key={d.id}
                      doc={d}
                      confirming={confirmId === d.id}
                      deleting={del.isPending}
                      onToggle={(v) => toggleActive(d, v)}
                      onEdit={() => openEditor({ id: d.id, title: d.title, kind: d.kind, body: d.body, is_active: d.is_active })}
                      onAskDelete={() => setConfirmId(d.id)}
                      onCancelDelete={() => setConfirmId(null)}
                      onDelete={() => remove(d.id)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {del.isError && <ErrorNote error={del.error} />}
        </GlassCard>

        <GlassCard hover={false} className="grid content-start gap-3">
          <h2 className="text-xl">Upload file</h2>
          <p className="hint">.txt, .md or .pdf, up to 2 MB. The text is split into short passages for the assistant.</p>
          <form className="grid gap-3" onSubmit={submitUpload} noValidate>
            <div className="field">
              <label htmlFor="kbFile">File</label>
              <input id="kbFile" ref={fileRef} className="input py-2" type="file" accept=".txt,.md,.pdf,text/plain,text/markdown,application/pdf" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setUploadError(null); setUploadDone(null); }} />
            </div>
            <div className="field">
              <label htmlFor="kbUploadKind">Kind of information</label>
              <select id="kbUploadKind" className="input" value={uploadKind} onChange={(e) => setUploadKind(e.target.value as KbKind)}>
                {KB_KINDS.map((k) => <option key={k} value={k}>{KB_KIND_LABEL[k]}</option>)}
              </select>
            </div>
            {uploadError && <p className="warn" role="alert">{uploadError}</p>}
            {uploadDone && <p className="text-sm font-bold text-leaf" role="status">{uploadDone}</p>}
            <GradientButton type="submit" variant="ink" disabled={upload.isPending} className="justify-self-start">{upload.isPending ? 'Uploading…' : 'Upload'}</GradientButton>
          </form>
        </GlassCard>
      </div>

      <GlassCard hover={false} className="grid gap-3" data-testid="assistant-preview">
        <h2 className="text-xl">Try the assistant</h2>
        <p className="hint">Ask what a customer would ask at the kiosk. Previews are not logged.</p>
        <form className="ask" role="search" onSubmit={submitAsk}>
          <label className="sr" htmlFor="kbAsk">Question</label>
          <input id="kbAsk" className="input" placeholder="is the paneer burger egg-free?" value={ask} onChange={(e) => setAsk(e.target.value)} maxLength={200} />
          <GradientButton type="submit" disabled={preview.isPending || !ask.trim()}>{preview.isPending ? 'Asking…' : 'Ask'}</GradientButton>
        </form>
        {preview.isError && <ErrorNote error={preview.error} />}
        {p && (
          <div className="grid gap-3" aria-live="polite">
            {(p.relevance?.blocked || guardrailsOf(p).blocked) && <BlockedBanner />}
            <div className="note"><b>{p.source === 'ai' ? 'AI' : 'TIP'}</b><span>{p.answer || 'No answer text.'}</span></div>
            <GuardrailPills guardrails={guardrailsOf(p)} />
            <p className="num text-xs text-muted" data-testid="retrieval">{`Retrieval: ${p.retrieval?.mode ?? 'keyword'} · ${p.retrieval?.embedder ?? '—'}`}</p>
            <div className="grid gap-1">
              <span className="eyebrow">Items</span>
              {p.results.length ? (
                <ol className="m-0 grid gap-1 pl-5 text-sm">
                  {p.results.map((r) => (
                    <li key={r.item_id}><b>{itemName.get(r.item_id) ?? `Item #${r.item_id}`}</b>{r.reason && <span className="text-muted">{` — ${r.reason}`}</span>}</li>
                  ))}
                </ol>
              ) : <p className="hint">No menu items for this question.</p>}
            </div>
            {(p.sources ?? []).length ? <KnowledgeSources sources={p.sources} title="Sources" /> : <p className="hint">No knowledge sources used.</p>}
            <RelevanceView relevance={p.relevance} itemName={(iid) => itemName.get(iid)} sources={p.sources ?? []} showBanner={false} />
          </div>
        )}
      </GlassCard>
    </PageWrapper>
  );
}

interface RowProps {
  doc: KbDocumentOut;
  confirming: boolean;
  deleting: boolean;
  onToggle: (v: boolean) => void;
  onEdit: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
}

function DocRow({ doc: d, confirming, deleting, onToggle, onEdit, onAskDelete, onCancelDelete, onDelete }: RowProps) {
  const stale = d.indexed_chunks < d.chunk_count;
  return (
    <>
      <tr className="border-t border-line align-top max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:py-2">
        <td className="py-2 pr-2">
          <b className="break-words">{d.title}</b>
          {d.source_filename && <span className="block text-xs text-muted">{d.source_filename}</span>}
          <span className="block text-xs text-muted sm:hidden">{`${KB_KIND_LABEL[d.kind] ?? d.kind} · ${d.indexed_chunks} of ${d.chunk_count} ${d.chunk_count === 1 ? 'chunk' : 'chunks'} indexed`}</span>
        </td>
        <td className="py-2 pr-2 max-sm:hidden">{KB_KIND_LABEL[d.kind] ?? d.kind}</td>
        <td className={stale ? 'num py-2 pr-2 text-right text-chili max-sm:hidden' : 'num py-2 pr-2 text-right max-sm:hidden'} title={stale ? 'Some chunks are not indexed yet. Use Reindex.' : undefined}>
          {stale ? `${d.indexed_chunks}/${d.chunk_count}` : d.chunk_count}
        </td>
        <td className="py-2 pr-2"><Switch checked={d.is_active} label={`${d.title} active`} onChange={onToggle} /></td>
        <td className="hidden whitespace-nowrap py-2 pr-2 text-muted sm:table-cell">{fmtDate(d.updated_at)}</td>
        <td className="py-2 max-sm:col-span-2 max-sm:pt-0">
          <div className="flex justify-end gap-1 whitespace-nowrap max-sm:justify-start">
            <button type="button" className="btn sm ghost" onClick={onEdit} aria-label={`Edit ${d.title}`}>Edit</button>
            <button type="button" className="btn sm danger" onClick={onAskDelete} aria-label={`Delete ${d.title}`}>Delete</button>
          </div>
        </td>
      </tr>
      {confirming && (
        <tr className="max-sm:block">
          <td colSpan={6} className="pb-3 max-sm:block">
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-chili/10 px-3 py-2" role="alert">
              <span className="min-w-0 flex-1 font-bold text-chili">{`Delete “${d.title}”? The assistant will stop using it.`}</span>
              <button type="button" className="btn sm ghost" onClick={onCancelDelete}>Keep</button>
              <button type="button" className="btn sm" onClick={onDelete} disabled={deleting}>Yes, delete</button>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
