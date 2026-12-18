import os
import re
import threading
from typing import Any
from uuid import uuid4

_POOL_LOCK = threading.Lock()
_CONNECTION_POOL: Any = None
_THREAD_HEX_RE = re.compile(r"^[0-9a-f]{32}$")


def mint_thread_id(user_id: int) -> str:
    """Mint a server-owned LangGraph thread identifier scoped to a single user."""
    if not isinstance(user_id, int) or isinstance(user_id, bool) or user_id <= 0:
        raise ValueError("user_id must be a positive integer.")
    return f"user:{user_id}:{uuid4().hex}"


def verify_thread_ownership(thread_id: str, user_id: int) -> bool:
    """Verify that thread_id belongs strictly to the authenticated user_id."""
    if (
        not isinstance(thread_id, str)
        or not isinstance(user_id, int)
        or isinstance(user_id, bool)
        or user_id <= 0
    ):
        return False

    prefix = f"user:{user_id}:"
    if not thread_id.startswith(prefix):
        return False

    suffix = thread_id[len(prefix) :]
    return bool(_THREAD_HEX_RE.fullmatch(suffix))


def _resolve_postgres_dsn() -> str:
    database_url = os.getenv("DATABASE_URL", "").strip()
    if not database_url:
        raise RuntimeError("DATABASE_URL must be configured for PostgresSaver.")
    if not database_url.startswith(("postgres://", "postgresql://")):
        raise RuntimeError(
            "AI checkpointer requires a PostgreSQL DATABASE_URL."
        )
    return database_url


def get_ai_connection_pool():
    """Lazily create and return a conservative psycopg_pool ConnectionPool."""
    global _CONNECTION_POOL
    if _CONNECTION_POOL is not None:
        return _CONNECTION_POOL

    with _POOL_LOCK:
        if _CONNECTION_POOL is None:
            from psycopg.rows import dict_row
            from psycopg_pool import ConnectionPool

            max_size = max(1, min(5, int(os.getenv("AI_DB_POOL_MAX_SIZE", "2"))))
            dsn = _resolve_postgres_dsn()
            _CONNECTION_POOL = ConnectionPool(
                conninfo=dsn,
                min_size=1,
                max_size=max_size,
                open=True,
                kwargs={
                    "autocommit": True,
                    "prepare_threshold": 0,
                    "row_factory": dict_row,
                },
            )
    return _CONNECTION_POOL


def get_checkpointer():
    """Return a LangGraph PostgresSaver backed by the shared PostgreSQL pool."""
    from langgraph.checkpoint.postgres import PostgresSaver

    pool = get_ai_connection_pool()
    return PostgresSaver(pool)


def close_ai_connection_pool() -> None:
    """Close the lazy AI PostgreSQL connection pool if it has been initialized."""
    global _CONNECTION_POOL
    with _POOL_LOCK:
        if _CONNECTION_POOL is not None:
            _CONNECTION_POOL.close()
            _CONNECTION_POOL = None
