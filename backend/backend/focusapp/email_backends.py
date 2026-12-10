import json
import logging
import urllib.error
import urllib.request
from email.utils import parseaddr

from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend

logger = logging.getLogger(__name__)

BREVO_SMTP_API_URL = "https://api.brevo.com/v3/smtp/email"


class BrevoAPIEmailBackend(BaseEmailBackend):
    """Send transactional emails via Brevo's v3 HTTPS API."""

    def send_messages(self, email_messages):
        if not email_messages:
            return 0

        api_key = getattr(settings, "BREVO_API_KEY", "")
        if not api_key:
            if not self.fail_silently:
                raise RuntimeError("BREVO_API_KEY is not configured.")
            return 0

        sent_count = 0
        for message in email_messages:
            if not message.to:
                continue
            try:
                self._send_single_message(message, api_key)
                sent_count += 1
            except Exception:
                if not self.fail_silently:
                    raise
        return sent_count

    def _send_single_message(self, message, api_key):
        sender_name, sender_email = parseaddr(
            message.from_email or settings.DEFAULT_FROM_EMAIL
        )
        resolved_name = sender_name or getattr(settings, "DEFAULT_FROM_NAME", "").strip()
        sender = {"email": sender_email or settings.DEFAULT_FROM_EMAIL}
        if resolved_name:
            sender["name"] = resolved_name

        payload = {
            "sender": sender,
            "to": [{"email": recipient} for recipient in message.to],
            "subject": message.subject,
            "textContent": message.body,
        }

        html_body = next(
            (
                content
                for content, mimetype in getattr(message, "alternatives", [])
                if mimetype == "text/html"
            ),
            None,
        )
        if html_body:
            payload["htmlContent"] = html_body

        request = urllib.request.Request(
            BREVO_SMTP_API_URL,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "accept": "application/json",
                "content-type": "application/json",
                "api-key": api_key,
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                if response.status < 200 or response.status >= 300:
                    logger.error(
                        "Brevo API email delivery failed: status=%s code=unexpected_status",
                        response.status,
                    )
                    raise RuntimeError(
                        f"Brevo API returned unexpected status {response.status}."
                    )
        except urllib.error.HTTPError as exc:
            error_code = "unknown"
            safe_body = ""
            try:
                raw_body = exc.read().decode("utf-8", errors="ignore")
                safe_body = raw_body.replace(api_key, "[REDACTED]")[:500]
                parsed = json.loads(raw_body) if raw_body else {}
                if isinstance(parsed, dict) and parsed.get("code"):
                    error_code = str(parsed["code"])
            except Exception:
                error_code = "unreadable_response"
            logger.error(
                "Brevo API email delivery failed: status=%s code=%s response=%s",
                exc.code,
                error_code,
                safe_body,
            )
            raise RuntimeError("Brevo email delivery failed.") from None
        except urllib.error.URLError as exc:
            logger.error("Brevo API connection error: %s", type(exc.reason).__name__)
            raise RuntimeError("Brevo email service unreachable.") from None
