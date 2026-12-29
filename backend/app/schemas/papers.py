from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


TemplateType = Literal["ieee", "apa", "mla", "acm", "springer"]
CitationStyle = Literal["ieee", "apa", "mla", "bibtex"]
AssistAction = Literal[
    "outline",
    "draft",
    "expand",
    "refine",
    "summarize",
    "abstract",
    "paraphrase",
]


class PaperSection(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    title: str = Field(..., min_length=1, max_length=200)
    content: str = Field(default="", max_length=60_000)
    guidance: str | None = Field(default=None, max_length=500)


class CitationItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    key: str = Field(..., min_length=1, max_length=64)
    title: str = Field(..., min_length=1, max_length=500)
    authors: list[str] = Field(default_factory=list)
    year: int | None = None
    venue: str | None = None
    doi: str | None = None
    url: str | None = None
    source: str | None = None
    abstract: str | None = None


class PaperCreateRequest(BaseModel):
    title: str = Field(default="Untitled Research Paper", min_length=1, max_length=500)
    authors: str = Field(default="", max_length=1000)
    affiliation: str = Field(default="", max_length=500)
    template: TemplateType = "ieee"
    citation_style: CitationStyle = "ieee"
    sections: list[PaperSection] = Field(default_factory=list)
    citations: list[CitationItem] = Field(default_factory=list)


class PaperUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=500)
    authors: str | None = Field(default=None, max_length=1000)
    affiliation: str | None = Field(default=None, max_length=500)
    template: TemplateType | None = None
    citation_style: CitationStyle | None = None
    sections: list[PaperSection] | None = None
    citations: list[CitationItem] | None = None


class PaperSummaryResponse(BaseModel):
    id: str
    title: str
    template: str
    citation_style: str
    word_count: int
    share_view_enabled: bool
    share_edit_enabled: bool
    created_at: datetime
    updated_at: datetime


class PaperResponse(BaseModel):
    id: str
    title: str
    authors: str
    affiliation: str
    template: str
    citation_style: str
    sections: list[PaperSection]
    citations: list[CitationItem]
    view_token: str
    edit_token: str
    share_view_enabled: bool
    share_edit_enabled: bool
    created_at: datetime
    updated_at: datetime


class ShareSettingsUpdateRequest(BaseModel):
    share_view_enabled: bool | None = None
    share_edit_enabled: bool | None = None
    rotate_view_token: bool = False
    rotate_edit_token: bool = False


class ShareSettingsResponse(BaseModel):
    paper_id: str
    view_token: str
    edit_token: str
    share_view_enabled: bool
    share_edit_enabled: bool


class SharedPaperResponse(BaseModel):
    id: str
    title: str
    authors: str
    affiliation: str
    template: str
    citation_style: str
    sections: list[PaperSection]
    citations: list[CitationItem]
    access_mode: Literal["view", "edit"]
    can_edit: bool
    updated_at: datetime


class PaperAssistRequest(BaseModel):
    action: AssistAction
    template: TemplateType = "ieee"
    citation_style: CitationStyle = "ieee"
    title: str = Field(default="", max_length=500)
    topic: str = Field(default="", max_length=1000)
    section_title: str = Field(default="", max_length=200)
    current_text: str = Field(default="", max_length=30_000)
    instructions: str = Field(default="", max_length=2000)
    all_sections: list[PaperSection] = Field(default_factory=list)
    citations: list[CitationItem] = Field(default_factory=list)


class PaperAssistResponse(BaseModel):
    action: AssistAction
    result: str
    suggested_sections: list[PaperSection] | None = None


class CitationSearchResult(BaseModel):
    id: str
    key: str
    title: str
    authors: list[str]
    year: int | None = None
    venue: str | None = None
    doi: str | None = None
    url: str | None = None
    source: str
    abstract: str | None = None
    formatted_apa: str
    formatted_ieee: str
    formatted_mla: str
    formatted_bibtex: str


class CitationSearchResponse(BaseModel):
    query: str
    results: list[CitationSearchResult]


class PlagiarismCheckRequest(BaseModel):
    title: str = Field(default="", max_length=500)
    sections: list[PaperSection] = Field(default_factory=list)
    citations: list[CitationItem] = Field(default_factory=list)


class PlagiarismMatch(BaseModel):
    section_id: str
    section_title: str
    sentence: str
    similarity_percent: float
    risk_level: Literal["high", "medium", "low"]
    source_title: str
    source_url: str | None = None
    source_doi: str | None = None
    source_provider: str
    matched_excerpt: str
    already_cited: bool = False


class PlagiarismCheckResponse(BaseModel):
    originality_score: float
    similarity_score: float
    total_words: int
    total_sentences_checked: int
    flagged_count: int
    matches: list[PlagiarismMatch]
    summary: str


class DocxExportRequest(BaseModel):
    title: str = Field(default="Untitled Research Paper", max_length=500)
    authors: str = Field(default="", max_length=1000)
    affiliation: str = Field(default="", max_length=500)
    template: TemplateType = "ieee"
    citation_style: CitationStyle = "ieee"
    sections: list[PaperSection] = Field(default_factory=list)
    citations: list[CitationItem] = Field(default_factory=list)
