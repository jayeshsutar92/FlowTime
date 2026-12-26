"""Backfill pgvector TaskEmbedding rows for existing DailyContribution tasks."""

import os
import time

from django.core.exceptions import ObjectDoesNotExist
from django.core.management.base import BaseCommand, CommandError

from focusapp.ai.embeddings import (
    EMBEDDING_DIMENSIONS,
    build_contribution_text,
    get_embedding_model_name,
    upsert_contribution_embedding,
)
from focusapp.models import DailyContribution


class Command(BaseCommand):
    help = "Backfill missing or outdated TaskEmbedding vectors for DailyContribution records."

    def add_arguments(self, parser):
        parser.add_argument(
            "--user-id",
            type=int,
            default=None,
            help="Optional user ID to backfill only one user's DailyContribution rows.",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Report how many tasks need embeddings without calling Gemini or writing DB rows.",
        )
        parser.add_argument(
            "--delay-ms",
            type=int,
            default=150,
            help="Delay in milliseconds between Gemini API requests (default: 150ms).",
        )
        parser.add_argument(
            "--limit",
            type=int,
            default=None,
            help="Optional maximum number of contributions to embed in this run.",
        )

    def handle(self, *args, **options):
        user_id = options.get("user_id")
        dry_run = bool(options.get("dry_run"))
        delay_ms = options.get("delay_ms")
        limit = options.get("limit")

        if user_id is not None and user_id <= 0:
            raise CommandError("--user-id must be a positive integer.")
        if delay_ms < 0 or delay_ms > 10000:
            raise CommandError("--delay-ms must be between 0 and 10000.")
        if limit is not None and limit <= 0:
            raise CommandError("--limit must be a positive integer.")

        target_model = get_embedding_model_name()
        queryset = DailyContribution.objects.select_related("embedding").order_by("id")
        if user_id is not None:
            queryset = queryset.filter(user_id=user_id)

        candidates: list[DailyContribution] = []
        missing_count = 0
        outdated_count = 0

        for contribution in queryset.iterator(chunk_size=200):
            snapshot = build_contribution_text(contribution)
            try:
                existing = contribution.embedding
            except ObjectDoesNotExist:
                existing = None

            if existing is None:
                missing_count += 1
                candidates.append(contribution)
            elif (
                existing.content_text != snapshot
                or existing.embedding_model != target_model
                or existing.embedding_dim != EMBEDDING_DIMENSIONS
            ):
                outdated_count += 1
                candidates.append(contribution)

            if limit is not None and len(candidates) >= limit:
                break

        if not candidates:
            self.stdout.write("All matching DailyContribution rows already have up-to-date embeddings.")
            return

        if dry_run:
            self.stdout.write(
                f"[DRY RUN] Found {len(candidates)} contribution(s) needing embeddings "
                f"(missing={missing_count}, outdated={outdated_count})."
            )
            return

        if not os.getenv("GEMINI_API_KEY", "").strip():
            raise CommandError(
                "GEMINI_API_KEY must be set in the environment before backfilling embeddings."
            )

        succeeded = 0
        failed = 0
        total = len(candidates)

        for idx, contribution in enumerate(candidates):
            result = upsert_contribution_embedding(contribution)
            if result is not None:
                succeeded += 1
            else:
                failed += 1

            if delay_ms > 0 and idx < total - 1:
                time.sleep(delay_ms / 1000.0)

        self.stdout.write(
            self.style.SUCCESS(
                f"Backfill complete: processed={total}, succeeded={succeeded}, failed={failed}."
            )
        )
