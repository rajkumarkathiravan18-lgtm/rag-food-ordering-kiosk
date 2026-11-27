"""Eval suite fixtures. The whole folder is skipped unless RUN_EVALS=1.

The suite runs the real pipeline (real Claude / Jev / Voyage when their keys are set) on
a fresh database seeded with the demo store, then judges the answers with DeepEval.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

RUN_EVALS = os.environ.get("RUN_EVALS") == "1"

if not RUN_EVALS:
    # Not collected at all: normal `pytest`, CI and `pytest tests/` never import deepeval.
    collect_ignore_glob = ["test_*.py"]
else:
    from evals.harness import configure_environment

    configure_environment()


@pytest.fixture(scope="session")
def kiosk_key(tmp_path_factory: pytest.TempPathFactory) -> str:
    from evals.harness import prepare_database

    key_file: Path = tmp_path_factory.mktemp("evals") / ".kiosk-key"
    return prepare_database(key_file)


@pytest.fixture(scope="session")
def app_client(kiosk_key: str) -> Iterator[Any]:
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as client:
        yield client
