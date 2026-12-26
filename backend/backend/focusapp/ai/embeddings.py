"""Lazy Gemini API embedding utilities for user-scoped task RAG memory."""

import logging
import os
import threading
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from focusapp.models import DailyContribution, TaskEmbedding

logger = logging.getLogger(__name__)

DEFAULT_GEMINI_EMBEDDING_MODEL = "gemini-embedding-001"
EMBEDDING_DIMENSIONS = 768


def get_embedding_model_name() -> str:
    """Return the configured Gemini embedding model name."""
    configured = os.getenv("GEMINI_EMBEDDING_MODEL", DEFAULT_GEMINI_EMBEDDING_MODEL).strip()
    return configured or DEFAULT_GEMINI_EMBEDDING_MODEL


def get_gemini_client() -> Any:
    """Lazily construct the Google GenAI client from runtime environment variables."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY must be configured to generate task embeddings."
        )

    from google import genai

    return genai.Client(api_key=api_key)


def build_contribution_text(contribution: "DailyContribution") -> str:
    """Format a deterministic text snapshot of a DailyContribution for embedding."""
    from django.utils import timezone

    today = timezone.localdate()
    if contribution.completed:
        status_label = "completed"
    elif contribution.scheduled_date > today:
        status_label = "upcoming"
    else:
        status_label = "pending"

    parts = [
        f"Date: {contribution.scheduled_date.isoformat()}",
        f"Status: {status_label}",
        f"Task: {(contribution.title or '').strip()}",
    ]
    notes = (contribution.notes or "").strip()
    if notes:
        parts.append(f"Notes: {notes}")
    return " | ".join(parts)


def embed_text(text: str) -> list[float]:
    """Generate a normalized fixed-dimension embedding vector using the Gemini API."""
    clean_text = text.strip()
    if not clean_text:
        raise ValueError("Cannot embed empty text.")

    from google.genai import types

    client = get_gemini_client()
    model_name = get_embedding_model_name()
    response = client.models.embed_content(
        model=model_name,
        contents=clean_text,
        config=types.EmbedContentConfig(
            output_dimensionality=EMBEDDING_DIMENSIONS,
        ),
    )

    embeddings = getattr(response, "embeddings", None) or []
    if not embeddings:
        raise RuntimeError("Gemini embedding response did not contain any vectors.")

    raw_values = getattr(embeddings[0], "values", None)
    if not raw_values:
        raise RuntimeError("Gemini embedding vector values are empty.")

    vector = [float(value) for value in raw_values]
    if len(vector) != EMBEDDING_DIMENSIONS:
        raise RuntimeError(
            f"Expected {EMBEDDING_DIMENSIONS}-dim embedding, got {len(vector)}."
        )
    return vector


def upsert_contribution_embedding(
    contribution: "DailyContribution",
) -> "TaskEmbedding | None":
    """Embed and upsert a TaskEmbedding scoped to the contribution's owner.

    Fails gracefully without raising when GEMINI_API_KEY is absent or an API/DB
    error occurs so task CRUD never breaks.
    """
    if not contribution or not getattr(contribution, "user_id", None):
        return None

    if not os.getenv("GEMINI_API_KEY", "").strip():
        logger.info(
            "Skipping embedding upsert for contribution_id=%s: GEMINI_API_KEY not set.",
            contribution.id,
        )
        return None

    from focusapp.models import TaskEmbedding

    content_text = build_contribution_text(contribution)
    model_name = get_embedding_model_name()

    try:
        vector = embed_text(content_text)
        task_embedding, _ = TaskEmbedding.objects.update_or_create(
            contribution=contribution,
            defaults={
                "user_id": contribution.user_id,
                "embedding": vector,
                "content_text": content_text,
                "embedding_model": model_name,
                "embedding_dim": len(vector),
            },
        )
        return task_embedding
    except Exception as exc:
        logger.warning(
            "Failed to upsert task embedding for contribution_id=%s (%s)",
            contribution.id,
            exc.__class__.__name__,
        )
        return None


def schedule_contribution_embedding_sync(
    contribution: "DailyContribution",
) -> None:
    """Dispatch non-blocking TaskEmbedding sync after transaction commit.

    Safely skips when GEMINI_API_KEY is unset and catches all exceptions so
    DailyContribution HTTP requests never block or fail.
    """
    if not contribution or not getattr(contribution, "id", None) or not getattr(contribution, "user_id", None):
        return

    if not os.getenv("GEMINI_API_KEY", "").strip():
        logger.debug(
            "Skipping embedding sync for contribution_id=%s: GEMINI_API_KEY not set.",
            contribution.id,
        )
        return

    from django.db import close_old_connections, connection, connections, transaction

    contribution_id = contribution.id

    def _run_sync(close_thread_connections: bool) -> None:
        if close_thread_connections:
            close_old_connections()
        try:
            from focusapp.models import DailyContribution

            fresh = DailyContribution.objects.filter(id=contribution_id).first()
            if fresh is not None:
                upsert_contribution_embedding(fresh)
        except Exception as exc:
            logger.warning(
                "Background embedding sync failed for contribution_id=%s (%s)",
                contribution_id,
                exc.__class__.__name__,
            )
        finally:
            if close_thread_connections:
                connections.close_all()

    def _dispatch() -> None:
        if connection.vendor == "sqlite":
            _run_sync(close_thread_connections=False)
            return
        thread = threading.Thread(
            target=_run_sync,
            args=(True,),
            name=f"embed-contrib-{contribution_id}",
            daemon=True,
        )
        thread.start()

    try:
        transaction.on_commit(_dispatch)
    except Exception as exc:
        logger.warning(
            "Failed to schedule embedding sync for contribution_id=%s (%s)",
            contribution_id,
            exc.__class__.__name__,
        )
