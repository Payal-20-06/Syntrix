import logging
from io import BytesIO
from fastapi import APIRouter, HTTPException, Depends, Request, status, File, UploadFile
from fastapi.responses import Response
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import undefer

from app.schemas.auth import (
    UserLoginRequest,
    UserSignUpRequest,
    GoogleAuthRequest,
    UserProfileResponse,
    AuthTokenResponse,
)
from app.core.config import settings
from app.core.email import EmailNotConfiguredError, send_password_reset_email
from app.core.rate_limit import check_rate_limit
from app.core.security import (
    verify_password,
    get_password_hash,
    password_fingerprint,
    create_access_token,
    get_current_user,
    create_password_reset_token,
    verify_password_reset_token,
    verify_google_credential,
)
from app.db.models import User
from app.db.session import get_session

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)
MAX_AVATAR_BYTES = 2 * 1024 * 1024
MAX_AVATAR_DIMENSION = 4096
MAX_AVATAR_PIXELS = 16_000_000


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.get("/providers")
async def get_auth_providers() -> dict[str, bool]:
    """Report which external auth and email capabilities are configured."""
    return {
        "google_enabled": bool(settings.GOOGLE_CLIENT_ID.strip()),
        "password_reset_enabled": settings.is_email_configured,
    }


def _avatar_url(user: User) -> str | None:
    return user.avatar_url


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    req: UserSignUpRequest,
    session: AsyncSession = Depends(get_session),
) -> AuthTokenResponse:
    email = req.email.lower()

    query = select(User).where(User.email == email)
    result = await session.execute(query)
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please log in.",
        )

    hashed_pwd = get_password_hash(req.password)
    display_name = f"{req.first_name or ''} {req.last_name or ''}".strip() or email.split("@")[0].title()

    new_user = User(
        email=email,
        hashed_password=hashed_pwd,
        first_name=req.first_name,
        last_name=req.last_name,
        workspace_name=req.workspace_name or "My Research Lab",
        research_domain=req.research_domain or "Machine Learning & GenAI",
        auth_provider="manual",
        is_active=True,
    )
    session.add(new_user)
    await session.commit()
    await session.refresh(new_user)

    token = create_access_token(data={"sub": new_user.email, "user_id": str(new_user.id)})

    profile = UserProfileResponse(
        id=new_user.id,
        email=new_user.email,
        name=display_name,
        first_name=new_user.first_name,
        last_name=new_user.last_name,
        workspace_name=new_user.workspace_name,
        research_domain=new_user.research_domain,
        avatar_url=_avatar_url(new_user),
        is_active=new_user.is_active,
        created_at=new_user.created_at,
    )

    return AuthTokenResponse(access_token=token, token_type="bearer", user=profile)


@router.post("/login", response_model=AuthTokenResponse)
async def login(
    req: UserLoginRequest,
    session: AsyncSession = Depends(get_session),
) -> AuthTokenResponse:
    email = req.email.lower()

    query = select(User).where(User.email == email)
    result = await session.execute(query)
    user = result.scalar_one_or_none()

    if not user or not user.hashed_password or not verify_password(req.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is inactive.",
        )

    display_name = f"{user.first_name or ''} {user.last_name or ''}".strip() or email.split("@")[0].title()
    token = create_access_token(data={"sub": user.email, "user_id": str(user.id)})

    profile = UserProfileResponse(
        id=user.id,
        email=user.email,
        name=display_name,
        first_name=user.first_name,
        last_name=user.last_name,
        workspace_name=user.workspace_name,
        research_domain=user.research_domain,
        avatar_url=_avatar_url(user),
        is_active=user.is_active,
        created_at=user.created_at,
    )

    return AuthTokenResponse(access_token=token, token_type="bearer", user=profile)


@router.post("/google", response_model=AuthTokenResponse)
async def google_auth(
    req: GoogleAuthRequest,
    session: AsyncSession = Depends(get_session),
) -> AuthTokenResponse:

    # 1. Verify the ID token with Google
    google_user = verify_google_credential(req.credential)

    # 2. Extract verified information
    google_id = google_user["sub"]
    user_email = google_user["email"].lower()

    display_name = google_user.get("name") or user_email.split("@")[0]
    first_name = google_user.get("given_name") or display_name.split(" ")[0]
    last_name = google_user.get("family_name") or ""

    avatar_url = google_user.get("picture")

    # 3. First, find an existing account using Google's unique ID
    result = await session.execute(
        select(User).where(User.google_id == google_id)
    )
    user = result.scalar_one_or_none()

    # 4. If Google ID is not found, check whether email already exists
    if not user:
        result = await session.execute(
            select(User).where(User.email == user_email)
        )
        existing_user = result.scalar_one_or_none()

        # Never automatically link an existing account by email alone
        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "An account with this email already exists. "
                    "Please sign in using your existing login method."
                ),
            )

        # 5. Create a new Google account
        user = User(
            email=user_email,
            hashed_password=None,
            first_name=first_name,
            last_name=last_name,
            workspace_name="Google Research Workspace",
            research_domain="Machine Learning & GenAI",
            auth_provider="google",
            google_id=google_id,
            avatar_url=avatar_url,
            is_active=True,
            is_verified=True,
        )

        session.add(user)
        await session.commit()
        await session.refresh(user)

    # 6. Reject inactive accounts
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is inactive.",
        )

    # 7. Generate your application's JWT
    full_name = (
        f"{user.first_name or ''} {user.last_name or ''}".strip()
        or display_name
    )

    token = create_access_token(
        data={
            "sub": user.email,
            "user_id": str(user.id),
        }
    )

    # 8. Prepare the user profile
    profile = UserProfileResponse(
        id=user.id,
        email=user.email,
        name=full_name,
        first_name=user.first_name,
        last_name=user.last_name,
        workspace_name=user.workspace_name,
        research_domain=user.research_domain,
        avatar_url=_avatar_url(user),
        is_active=user.is_active,
        created_at=user.created_at,
    )

    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        user=profile,
    )
class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=10)
    new_password: str = Field(..., min_length=8)


@router.get("/me", response_model=UserProfileResponse)
async def get_me(current_user: User = Depends(get_current_user)) -> UserProfileResponse:
    display_name = (
        f"{current_user.first_name or ''} {current_user.last_name or ''}".strip()
        or current_user.email.split("@")[0].title()
    )
    return UserProfileResponse(
        id=current_user.id,
        email=current_user.email,
        name=display_name,
        first_name=current_user.first_name,
        last_name=current_user.last_name,
        workspace_name=current_user.workspace_name,
        research_domain=current_user.research_domain,
        avatar_url=_avatar_url(current_user),
        is_active=current_user.is_active,
        created_at=current_user.created_at,
    )


@router.put("/me/avatar", response_model=UserProfileResponse)
async def upload_profile_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> UserProfileResponse:
    image = await file.read(MAX_AVATAR_BYTES + 1)
    if len(image) > MAX_AVATAR_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Profile image must be 2 MB or smaller.",
        )

    try:
        with Image.open(BytesIO(image)) as uploaded_image:
            image_format = uploaded_image.format
            width, height = uploaded_image.size
            if (
                width > MAX_AVATAR_DIMENSION
                or height > MAX_AVATAR_DIMENSION
                or width * height > MAX_AVATAR_PIXELS
            ):
                raise HTTPException(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    detail="Profile image dimensions must be 4096 px or smaller.",
                )
            uploaded_image.verify()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a valid PNG, JPEG, or WebP image.",
        ) from None

    media_type = {
        "PNG": "image/png",
        "JPEG": "image/jpeg",
        "WEBP": "image/webp",
    }.get(image_format)
    if media_type not in {"image/png", "image/jpeg", "image/webp"}:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Upload a PNG, JPEG, or WebP image.",
        )

    current_user.avatar_data = image
    current_user.avatar_media_type = media_type
    current_user.avatar_url = "/api/auth/me/avatar"
    await session.commit()
    await session.refresh(current_user)

    display_name = (
        f"{current_user.first_name or ''} {current_user.last_name or ''}".strip()
        or current_user.email.split("@")[0].title()
    )
    return UserProfileResponse(
        id=current_user.id,
        email=current_user.email,
        name=display_name,
        first_name=current_user.first_name,
        last_name=current_user.last_name,
        workspace_name=current_user.workspace_name,
        research_domain=current_user.research_domain,
        avatar_url=current_user.avatar_url,
        is_active=current_user.is_active,
        created_at=current_user.created_at,
    )


@router.get("/me/avatar")
async def get_profile_avatar(
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> Response:
    user = await session.scalar(
        select(User)
        .options(undefer(User.avatar_data), undefer(User.avatar_media_type))
        .where(User.id == current_user.id)
    )
    if not user or not user.avatar_data or not user.avatar_media_type:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No profile photo uploaded.")

    return Response(
        content=user.avatar_data,
        media_type=user.avatar_media_type,
        headers={"Cache-Control": "private, no-store"},
    )


@router.post("/forgot-password")
async def forgot_password(
    req: ForgotPasswordRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    if not settings.is_email_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password reset email delivery is not configured.",
        )

    email = req.email.lower().strip()
    ip = _client_ip(request)
    allowed_ip, retry_ip = check_rate_limit(f"forgot_ip:{ip}", limit=15, window_seconds=900)
    if not allowed_ip:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many password reset requests. Please try again later.",
            headers={"Retry-After": str(retry_ip)},
        )
    allowed_email, retry_email = check_rate_limit(f"forgot_email:{email}", limit=5, window_seconds=900)
    if not allowed_email:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many password reset requests. Please try again later.",
            headers={"Retry-After": str(retry_email)},
        )

    result = await session.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user and user.is_active:
        reset_token = create_password_reset_token(
            user.email, password_fingerprint(user.hashed_password)
        )
        reset_link = f"{settings.frontend_base_url}/reset-password?token={reset_token}"
        try:
            await send_password_reset_email(user.email, reset_link)
        except EmailNotConfiguredError:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Password reset email delivery is not configured.",
            ) from None
        except Exception:
            logger.exception("Failed to deliver password reset email")

    return {
        "message": (
            "If an account exists, reset instructions will be sent if email delivery succeeds. "
            "This response does not confirm account existence or email delivery."
        )
    }


@router.post("/reset-password")
async def reset_password(
    req: ResetPasswordRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    ip = _client_ip(request)
    allowed_ip, retry_ip = check_rate_limit(f"reset_ip:{ip}", limit=15, window_seconds=900)
    if not allowed_ip:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many password reset attempts. Please try again later.",
            headers={"Retry-After": str(retry_ip)},
        )

    verified = verify_password_reset_token(req.token)
    if not verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )
    email, token_pwd_fp = verified

    result = await session.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )

    if token_pwd_fp != password_fingerprint(user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token",
        )

    user.hashed_password = get_password_hash(req.new_password)
    await session.commit()
    return {"message": "Password updated successfully"}