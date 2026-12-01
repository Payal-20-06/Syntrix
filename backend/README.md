# Backend deployment configuration

## Required security configuration

Copy `.env.example` to `.env` for local setup and set values privately. Do not commit `.env` or paste secret values into logs.

- `SECRET_KEY`: provide a unique, random value of at least 32 characters. Production startup rejects missing, weak, or known development values.
- `ENVIRONMENT=production` and `DEBUG=False` should be used in production.
- `GOOGLE_CLIENT_ID`: configure the Google OAuth web client ID used by both the frontend and backend. Google sign-in stays disabled unless the backend has this value.
- `VITE_GOOGLE_CLIENT_ID`: set the same OAuth web client ID in the frontend build environment. The backend verifies each ID token and its audience.

## Password-reset email

Password reset is available only when SMTP delivery is configured. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_USE_TLS`, `SMTP_USE_SSL`, and `EMAIL_FROM` in the backend environment. No reset token is written to application logs. Responses do not confirm whether an account exists or whether email delivery succeeded; monitor server-side delivery errors.

For local testing with Gmail, use `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USE_TLS=True`, and `SMTP_USE_SSL=False`. Set `SMTP_USERNAME` and `EMAIL_FROM` to the sending Gmail address, and use a Google App Password for `SMTP_PASSWORD` (not the account password). Keep these values in the private backend `.env` or deployment secret store, then restart the backend. The reset button remains disabled until the backend reports email delivery as configured.

Protect reset endpoints with shared Redis-backed rate limiting in multi-worker or multi-instance deployments. If Redis is unavailable, the application logs the failure and falls back to process-local limits, which are not shared across workers. A shared Redis service or equivalent reverse-proxy rate limiting is required for consistent production enforcement.

## Health probes

- `GET /health` checks process liveness only; it does not depend on PostgreSQL.
- `GET /api/health/ready` checks PostgreSQL connectivity and returns `503` when the database is unavailable.
- `GET /api/health` remains an alias for the database readiness check.
