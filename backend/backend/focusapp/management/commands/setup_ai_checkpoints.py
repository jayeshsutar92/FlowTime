from django.core.management.base import BaseCommand

from focusapp.ai.checkpointer import close_ai_connection_pool, get_checkpointer


class Command(BaseCommand):
    help = "Initialize LangGraph PostgreSQL checkpoint tables for the AI Focus Coach."

    def handle(self, *args, **options):
        try:
            checkpointer = get_checkpointer()
            checkpointer.setup()
            self.stdout.write(
                self.style.SUCCESS("AI Focus Coach checkpoint tables are ready.")
            )
        finally:
            close_ai_connection_pool()
