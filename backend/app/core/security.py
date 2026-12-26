from datetime import datetime, timedelta, timezone
import hashlib
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.vector_store import get_shared_http_session
from app.db.models import User
from app.db.session import get_session
from google.oauth2 import id_token
from google.auth.transport import requests

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)
GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}
_google_transport_request: requests.Request | None = None


def _get_google_transport_request() -> requests.Request:
    """Reuse a single pooled transport session for Google JWKS verification."""
    global _google_transport_request
    if _google_transport_request is None:
        _google_transport_request = requests.Request(session=get_shared_http_session())
    return _google_transport_request


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify raw password against bcrypt hashed password."""
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    """Generate bcrypt password hash."""
    return pwd_context.hash(password)


def password_fingerprint(hashed_password: str | None) -> str:
    """Return a short hash prefix of the user's current password hash for single-use reset tokens."""
    return hashlib.sha256((hashed_password or "").encode("utf-8")).hexdigest()[:16]


def create_access_token(data: dict, expires_delta: timedelta | None = None) -> str:
    """Generate signed JWT token."""
    if not settings.SECRET_KEY.strip():
        raise RuntimeError("SECRET_KEY must be configured to sign access tokens.")
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_password_reset_token(email: str, pwd_fp: str = "") -> str:
    """Generate a short-lived (15 min) signed JWT for password resets."""
    if not settings.SECRET_KEY.strip():
        raise RuntimeError("SECRET_KEY must be configured to sign reset tokens.")
    expire = datetime.now(timezone.utc) + timedelta(minutes=15)
    payload = {
        "sub": email.lower(),
        "scope": "password_reset",
        "pwd_fp": pwd_fp,
        "exp": expire,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def verify_password_reset_token(token: str) -> tuple[str, str] | None:
    """Return (email, pwd_fp) if reset token is valid and scoped for password_reset."""
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        if payload.get("scope") != "password_reset":
            return None
        email = payload.get("sub")
        if not email:
            return None
        return str(email).lower(), str(payload.get("pwd_fp") or "")
    except JWTError:
        return None


async def get_optional_user(
    token: str | None = Depends(oauth2_scheme),
    session: AsyncSession = Depends(get_session),
) -> User | None:
    """Return the authenticated User if a valid Bearer token is sent, else None."""
    if not token:
        return None
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        email: str | None = payload.get("sub")
        if not email or payload.get("scope") == "password_reset":
            return None
    except JWTError:
        return None

    result = await session.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        return None
    return user

async def get_current_user(
    user: User | None = Depends(get_optional_user),
) -> User:
    """Enforce valid JWT authentication on protected endpoints."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user
def verify_google_credential(credential: str) -> dict:
    """Verify a Google ID token and return its trusted claims."""
    client_id = settings.GOOGLE_CLIENT_ID.strip()
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google authentication is not configured.",
        )

    try:
        google_user = id_token.verify_oauth2_token(
            credential,
            _get_google_transport_request(),
            client_id,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google ID token.",
        ) from exc

    if google_user.get("iss") not in GOOGLE_ISSUERS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google token issuer.",
        )

    if google_user.get("aud") != client_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Google token audience.",
        )

    if google_user.get("email_verified") is not True:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google email is not verified.",
        )

    if not google_user.get("sub") or not google_user.get("email"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token is missing required information.",
        )

    return google_user