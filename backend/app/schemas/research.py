from typing import Literal
from pydantic import BaseModel, Field, field_validator


class ResearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    session_id: str | None = Field(default=None, max_length=64)
    reasoning_mode: Literal["standard", "deep_think"] = "deep_think"

    @field_validator("query")
    @classmethod
    def query_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("A research query is required.")
        return stripped

    @field_validator("reasoning_mode", mode="before")
    @classmethod
    def default_reasoning_mode(cls, value: str | None) -> str:
        if value is None or (isinstance(value, str) and not value.strip()):
            return "deep_think"
        return value


class ResearchSource(BaseModel):
    source_id: str  # e.g. "S1", "S2" — unique within a response
    title: str
    url: str | None = None
    snippet: str | None = None
    # Optional provenance metadata preserved when available
    provider: str | None = None   # "arxiv" | "tavily" | "duckduckgo" | "pdf"
    doi: str | None = None
    authors: str | None = None
    year: int | None = None
    pdf_page: int | None = None


class ResearchResponse(BaseModel):
    answer: str
    sources: list[ResearchSource]
    key_findings: list[str]
    session_id: str


class PdfUploadResponse(BaseModel):
    session_id: str
    filename: str
    page_count: int
    total_chars: int
    preview: str
    message: str


# ---------------------------------------------------------------------------
# Tool execution schemas
# ---------------------------------------------------------------------------

SUPPORTED_TOOLS = {"arxiv", "tavily", "duckduckgo", "pdf"}


class ToolExecuteRequest(BaseModel):
    tool: str = Field(
        ...,
        description="Tool name: 'arxiv' | 'tavily' | 'duckduckgo' | 'pdf'",
    )
    query: str = Field(min_length=1, max_length=2000)
    session_id: str | None = Field(
        default=None,
        max_length=64,
        description="Required only for the 'pdf' tool to scope retrieval to a session.",
    )
    max_results: int = Field(default=5, ge=1, le=20)

    @field_validator("query")
    @classmethod
    def tool_query_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("A search query is required.")
        return stripped


class ToolExecuteResponse(BaseModel):
    tool: str
    query: str
    results: list[ResearchSource]
    result_count: int