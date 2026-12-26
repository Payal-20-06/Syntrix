from pydantic import BaseModel, Field, field_validator


class MemoryStoreRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=10000)
    title: str | None = Field(default=None, max_length=255)
    session_id: str | None = Field(default=None, max_length=64)
    source_url: str | None = Field(default=None, max_length=1000)
    tags: list[str] = Field(default_factory=list, max_length=15)

    @field_validator("content")
    @classmethod
    def content_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Memory content is required.")
        return stripped


class MemoryItemResponse(BaseModel):
    memory_id: str
    title: str
    content: str
    session_id: str | None = None
    source_url: str | None = None
    tags: list[str] = Field(default_factory=list)
    score: float | None = None
    backend: str
    created_at: str | None = None


class MemorySearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=5, ge=1, le=25)
    session_id: str | None = Field(default=None, max_length=64)

    @field_validator("query")
    @classmethod
    def query_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("A memory search query is required.")
        return stripped


class MemorySearchResponse(BaseModel):
    query: str
    backend: str
    pinecone_configured: bool
    result_count: int
    results: list[MemoryItemResponse]


class MemoryStatusResponse(BaseModel):
    active_backend: str
    pinecone_configured: bool
    pinecone_index_name: str
    pinecone_namespace: str
    embed_model: str
