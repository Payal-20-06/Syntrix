import asyncio
from email.message import EmailMessage
import smtplib
import ssl

from app.core.config import settings


class EmailNotConfiguredError(RuntimeError):
    """Raised when password-reset email delivery is requested without SMTP configuration."""


def _send_smtp_message(message: EmailMessage) -> None:
    host = settings.SMTP_HOST.strip()
    port = settings.SMTP_PORT
    timeout = 10

    if settings.SMTP_USE_SSL:
        context = ssl.create_default_context()
        with smtplib.SMTP_SSL(host, port, timeout=timeout, context=context) as server:
            if settings.SMTP_USERNAME.strip():
                server.login(settings.SMTP_USERNAME.strip(), settings.SMTP_PASSWORD)
            server.send_message(message)
        return

    with smtplib.SMTP(host, port, timeout=timeout) as server:
        if settings.SMTP_USE_TLS:
            server.starttls(context=ssl.create_default_context())
        if settings.SMTP_USERNAME.strip():
            server.login(settings.SMTP_USERNAME.strip(), settings.SMTP_PASSWORD)
        server.send_message(message)


async def send_password_reset_email(to_email: str, reset_link: str) -> None:
    """Send a password-reset email via the configured SMTP provider."""
    if not settings.is_email_configured:
        raise EmailNotConfiguredError("Password reset email delivery is not configured.")

    msg = EmailMessage()
    msg["Subject"] = f"{settings.APP_NAME} — Password Reset"
    msg["From"] = settings.EMAIL_FROM.strip()
    msg["To"] = to_email
    msg.set_content(
        "We received a request to reset your password.\n\n"
        f"Reset your password using this link (valid for 15 minutes):\n{reset_link}\n\n"
        "If you did not request a password reset, you can safely ignore this email.\n"
    )

    await asyncio.to_thread(_send_smtp_message, msg)
