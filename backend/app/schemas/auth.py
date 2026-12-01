from datetime import datetime
from pydantic import BaseModel, ConfigDict, EmailStr, Field

class UserLoginRequest(BaseModel):
    """Schema for user authentication (Login)."""
    email: EmailStr = Field(..., description="User email address")
    password: str = Field(..., min_length=6, description="User raw password")


class UserSignUpRequest(BaseModel):
    """Schema for user registration (Sign Up - Steps 1, 2, 3)."""
    email: EmailStr = Field(..., description="User email address")
    password: str = Field(..., min_length=8, description="Minimum 8 characters password")
    first_name: str | None = Field(default=None, max_length=100, description="First name")
    last_name: str | None = Field(default=None, max_length=100, description="Last name")
    workspace_name: str | None = Field(default=None, max_length=150, description="Workspace or Lab name")
    research_domain: str | None = Field(default="Machine Learning & GenAI", max_length=150, description="Research discipline")

class GoogleAuthRequest(BaseModel):
    credential: str = Field(
        ...,
        min_length=1,
        description="Google ID token received from Google OAuth",
    )


# Response Schemas

class UserProfileResponse(BaseModel):
    """Safe user profile response (excludes password hash)."""
    id: str | int
    email: EmailStr
    name: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    workspace_name: str | None = None
    research_domain: str | None = None
    avatar_url: str | None = None
    is_active: bool = True
    created_at: datetime | None = None

    model_config = ConfigDict(from_attributes=True)


class AuthTokenResponse(BaseModel):
    """JWT bearer token response returned upon successful login / registration."""
    access_token: str
    token_type: str = "bearer"
    user: UserProfileResponse
