"""Management command to prune stale AI Focus Coach PostgreSQL checkpoints."""

from django.core.management.base import BaseCommand, CommandError

from focusapp.ai.checkpointer import (
    close_ai_connection_pool,
    get_ai_connection_pool,
    get_checkpointer,
)

DEFAULT_PRUNE_BATCH_SIZE = 100


class Command(BaseCommand):
    help = "Prune historical LangGraph checkpoints while retaining the latest state per thread."

    def add_arguments(self, parser):
        parser.add_argument(
            "--user-id",
            type=int,
            default=None,
            help="Optional user ID to prune only threads prefixed with user:<user_id>:.",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report matching thread counts without deleting any checkpoints.",
        )

    def handle(self, *args, **options):
        user_id = options.get("user_id")
        dry_run = bool(options.get("dry_run"))

        if user_id is not None and user_id <= 0:
            raise CommandError("--user-id must be a positive integer.")

        try:
            pool = get_ai_connection_pool()
            with pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT to_regclass('public.checkpoints') AS table_name;")
                    table_row = cur.fetchone()
                    table_exists = (
                        table_row["table_name"]
                        if isinstance(table_row, dict)
                        else table_row[0]
                    )
                    if not table_exists:
                        self.stdout.write(
                            "AI checkpoint tables have not been initialized yet. Nothing to prune."
                        )
                        return

                    if user_id is not None:
                        cur.execute(
                            "SELECT DISTINCT thread_id FROM checkpoints "
                            "WHERE thread_id LIKE %s ORDER BY thread_id;",
                            (f"user:{user_id}:%",),
                        )
                    else:
                        cur.execute(
                            "SELECT DISTINCT thread_id FROM checkpoints ORDER BY thread_id;"
                        )

                    rows = cur.fetchall()
                    thread_ids = [
                        row["thread_id"] if isinstance(row, dict) else row[0]
                        for row in rows
                    ]

            if not thread_ids:
                self.stdout.write("No AI Focus Coach threads matched for pruning.")
                return

            if dry_run:
                self.stdout.write(
                    f"[DRY RUN] Would prune {len(thread_ids)} AI Focus Coach thread(s) "
                    "using strategy='keep_latest'."
                )
                return

            checkpointer = get_checkpointer()
            for idx in range(0, len(thread_ids), DEFAULT_PRUNE_BATCH_SIZE):
                batch = thread_ids[idx : idx + DEFAULT_PRUNE_BATCH_SIZE]
                checkpointer.prune(batch, strategy="keep_latest")

            self.stdout.write(
                self.style.SUCCESS(
                    f"Pruned {len(thread_ids)} AI Focus Coach thread(s) using strategy='keep_latest'."
                )
            )
        finally:
            close_ai_connection_pool()
