import json
import logging
import re
import secrets
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from langchain_core.messages import HumanMessage, SystemMessage
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agent.nodes import get_cached_llm
from app.core.guardrails import check_input_rails, check_output_rails
from app.core.paper_tools import (
    build_paper_docx_bytes,
    run_plagiarism_check,
    search_academic_citations,
)
from app.core.security import get_current_user
from app.db.models import ResearchPaper, User
from app.db.session import get_session
from app.schemas.papers import (
    CitationItem,
    CitationSearchResponse,
    DocxExportRequest,
    PaperAssistRequest,
    PaperAssistResponse,
    PaperCreateRequest,
    PaperResponse,
    PaperSection,
    PaperSummaryResponse,
    PaperUpdateRequest,
    PlagiarismCheckRequest,
    PlagiarismCheckResponse,
    SharedPaperResponse,
    ShareSettingsResponse,
    ShareSettingsUpdateRequest,
)

router = APIRouter(prefix="/papers", tags=["papers"])
logger = logging.getLogger(__name__)


def _new_share_token(prefix: str) -> str:
    return f"{prefix}_{secrets.token_urlsafe(24)}"


def _count_words(sections: list[dict] | list[PaperSection]) -> int:
    total = 0
    for s in sections or []:
        text = s.get("content", "") if isinstance(s, dict) else s.content
        total += len(re.findall(r"\b\w+\b", text or ""))
    return total


def _serialize_paper(paper: ResearchPaper) -> PaperResponse:
    return PaperResponse(
        id=paper.id,
        title=paper.title,
        authors=paper.authors,
        affiliation=paper.affiliation,
        template=paper.template,
        citation_style=paper.citation_style,
        sections=[PaperSection(**s) for s in (paper.sections or [])],
        citations=[CitationItem(**c) for c in (paper.citations or [])],
        view_token=paper.view_token,
        edit_token=paper.edit_token,
        share_view_enabled=paper.share_view_enabled,
        share_edit_enabled=paper.share_edit_enabled,
        created_at=paper.created_at,
        updated_at=paper.updated_at,
    )


# ----------------- PUBLIC UTILITY & COLLABORATION ROUTES -----------------

@router.get("/citations/search", response_model=CitationSearchResponse)
async def lookup_citations(
    q: str = Query(..., min_length=2, max_length=300, description="Paper title, keywords, or DOI"),
    limit: int = Query(default=10, ge=1, le=20),
) -> CitationSearchResponse:
    """Look up academic papers by title or DOI via CrossRef, Semantic Scholar, and arXiv."""
    results = await search_academic_citations(q, limit=limit)
    return CitationSearchResponse(query=q, results=results)


@router.post("/plagiarism-check", response_model=PlagiarismCheckResponse)
async def check_paper_plagiarism(req: PlagiarismCheckRequest) -> PlagiarismCheckResponse:
    """Run an originality and similarity check against CrossRef, arXiv, web, and saved references."""
    return await run_plagiarism_check(req.title, req.sections, req.citations)


@router.post("/export/docx")
async def export_paper_docx(req: DocxExportRequest) -> Response:
    """Export any research paper draft as a formatted Microsoft Word (.docx) document."""
    docx_bytes = build_paper_docx_bytes(
        title=req.title,
        authors=req.authors,
        affiliation=req.affiliation,
        template=req.template,
        citation_style=req.citation_style,
        sections=req.sections,
        citations=req.citations,
    )
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", (req.title or "research_paper").strip())[:60].strip("_") or "research_paper"
    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{slug}.docx"'},
    )


@router.post("/assist", response_model=PaperAssistResponse)
async def paper_ai_assist(req: PaperAssistRequest) -> PaperAssistResponse:
    """AI Academic Writing Assistant: outline, draft, expand, refine, summarize, abstract, paraphrase."""
    probe = f"{req.title}\n{req.topic}\n{req.section_title}\n{req.instructions}\n{req.current_text[:1500]}"
    in_check = check_input_rails(probe)
    if not in_check.allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=in_check.reason or "Request blocked by safety guardrails.",
        )

    citations_context = ""
    if req.citations:
        lines = []
        for idx, c in enumerate(req.citations[:20], start=1):
            marker = f"[{idx}]" if req.citation_style == "ieee" else f"({(c.authors[0].split()[-1] if c.authors else 'Author')}, {c.year or 'n.d.'})"
            lines.append(f"{marker} {c.title} ({c.year or 'n.d.'})")
        citations_context = "\nAvailable Citations (cite accurately using these markers where relevant):\n" + "\n".join(lines)

    sections_summary = ""
    if req.all_sections:
        parts = [f"### {s.title}\n{(s.content or '')[:700]}" for s in req.all_sections[:10] if s.content.strip()]
        if parts:
            sections_summary = "\nCurrent Manuscript Context:\n" + "\n\n".join(parts)

    system_prompt = (
        f"You are Syntrix Academic Writing Assistant helping author a formal {req.template.upper()} research paper "
        f"using {req.citation_style.upper()} citation style.\n"
        "- Write clear, publication-ready scholarly prose in Markdown.\n"
        "- Use LaTeX math ($...$ inline, $$...$$ display) and Markdown tables where helpful.\n"
        "- Never fabricate fake DOIs or fake citations; only cite from the provided citations list if given.\n"
        "- Output ONLY the requested academic content without conversational filler."
    )

    if req.action == "outline":
        user_prompt = (
            f"Create a structured academic paper outline in {req.template.upper()} style for the topic:\n"
            f"Topic / Title: {req.topic or req.title or 'Untitled Research Topic'}\n"
            f"Extra instructions: {req.instructions or 'None'}\n"
            "Return valid JSON ONLY as an object with key 'sections', where each item has "
            "{'id': slug, 'title': string, 'content': string (bulleted drafting guide & opening thesis), 'guidance': short 1-line tip}.\n"
            "Include: Abstract, Introduction, Literature Review, Methodology, Results, Discussion, Conclusion."
        )
    elif req.action == "draft":
        user_prompt = (
            f"Draft the '{req.section_title or 'Section'}' section for paper '{req.title}'.\n"
            f"Topic: {req.topic}\n"
            f"Notes / existing draft:\n{req.current_text}\n"
            f"Instructions: {req.instructions or 'Write 2-3 thorough academic paragraphs.'}\n"
            f"{citations_context}\n{sections_summary}"
        )
    elif req.action == "expand":
        user_prompt = (
            f"Expand and deepen the following '{req.section_title}' draft with richer scholarly detail, "
            "clear transitions, and analytical rigor while preserving the author's core claims.\n"
            f"Instructions: {req.instructions or 'Expand cleanly into full academic prose.'}\n"
            f"Text to expand:\n{req.current_text}\n{citations_context}"
        )
    elif req.action == "refine":
        user_prompt = (
            f"Rewrite and polish the following '{req.section_title}' text into crisp, publication-grade formal academic tone "
            f"matching {req.template.upper()} standards. Eliminate informal phrasing, redundancy, and grammatical flaws.\n"
            f"Instructions: {req.instructions or 'Keep all technical meaning and equations intact.'}\n"
            f"Text:\n{req.current_text}"
        )
    elif req.action == "summarize":
        user_prompt = (
            f"Summarize the following notes/text into a concise, structured academic synthesis suitable for '{req.section_title or 'Literature Review'}'.\n"
            f"Notes:\n{req.current_text}\n{req.instructions}"
        )
    elif req.action == "abstract":
        user_prompt = (
            f"Auto-generate a crisp, publication-ready {req.template.upper()} Abstract (150–250 words) "
            "covering motivation, methodology, key results, and significance based on the manuscript below.\n"
            f"Paper Title: {req.title}\n{sections_summary}\n{req.instructions}"
        )
    else:  # paraphrase
        user_prompt = (
            "Paraphrase the following passage into completely original, high-clarity formal academic prose "
            "so it preserves the factual meaning without copying phrasing or sentence structure. "
            "Retain any citation markers.\n"
            f"Guidance: {req.instructions or 'Ensure strong originality while keeping precision.'}\n"
            f"Passage:\n{req.current_text}"
        )

    try:
        llm = get_cached_llm(temperature=0.35, max_tokens=2048)
        response = await llm.ainvoke([SystemMessage(content=system_prompt), HumanMessage(content=user_prompt)])
        raw_text = response.content if isinstance(response.content, str) else str(response.content)
    except Exception as exc:
        logger.exception("Paper AI assistant invocation failed")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"AI Writing Assistant error: {exc}",
        )

    out_check = check_output_rails(raw_text)
    cleaned = out_check.sanitized_text.strip()

    suggested_sections: list[PaperSection] | None = None
    if req.action == "outline":
        try:
            json_blob = cleaned
            fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
            if fence:
                json_blob = fence.group(1).strip()
            parsed = json.loads(json_blob)
            raw_secs = parsed.get("sections") if isinstance(parsed, dict) else parsed
            if isinstance(raw_secs, list) and raw_secs:
                suggested_sections = [
                    PaperSection(
                        id=str(s.get("id") or f"sec_{idx}"),
                        title=str(s.get("title") or f"Section {idx + 1}"),
                        content=str(s.get("content") or ""),
                        guidance=str(s.get("guidance") or "")[:400] or None,
                    )
                    for idx, s in enumerate(raw_secs)
                    if isinstance(s, dict)
                ]
        except Exception:
            suggested_sections = None

    return PaperAssistResponse(
        action=req.action,
        result=cleaned,
        suggested_sections=suggested_sections,
    )


@router.get("/shared/{token}", response_model=SharedPaperResponse)
async def get_shared_paper(
    token: str,
    session: AsyncSession = Depends(get_session),
) -> SharedPaperResponse:
    """Access a shared research paper via either its View-Only or Editable token."""
    stmt = select(ResearchPaper).where(
        or_(ResearchPaper.view_token == token, ResearchPaper.edit_token == token)
    )
    res = await session.execute(stmt)
    paper = res.scalar_one_or_none()
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared paper link not found.")

    if paper.edit_token == token:
        if not paper.share_edit_enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Editable sharing has been disabled by the paper owner.",
            )
        access_mode = "edit"
        can_edit = True
    else:
        if not paper.share_view_enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="View-only sharing has been disabled by the paper owner.",
            )
        access_mode = "view"
        can_edit = False

    return SharedPaperResponse(
        id=paper.id,
        title=paper.title,
        authors=paper.authors,
        affiliation=paper.affiliation,
        template=paper.template,
        citation_style=paper.citation_style,
        sections=[PaperSection(**s) for s in (paper.sections or [])],
        citations=[CitationItem(**c) for c in (paper.citations or [])],
        access_mode=access_mode,  # type: ignore[arg-type]
        can_edit=can_edit,
        updated_at=paper.updated_at,
    )


@router.put("/shared/{token}", response_model=SharedPaperResponse)
async def update_shared_paper(
    token: str,
    req: PaperUpdateRequest,
    session: AsyncSession = Depends(get_session),
) -> SharedPaperResponse:
    """Save collaborative edits to a shared paper (STRICTLY requires enabled edit_token)."""
    stmt = select(ResearchPaper).where(
        or_(ResearchPaper.view_token == token, ResearchPaper.edit_token == token)
    )
    res = await session.execute(stmt)
    paper = res.scalar_one_or_none()
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared paper link not found.")

    if paper.edit_token != token:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This link is view-only (non-editable). Ask the owner for an editable link.",
        )
    if not paper.share_edit_enabled:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Editable sharing has been disabled by the paper owner.",
        )

    if req.title is not None:
        paper.title = req.title
    if req.authors is not None:
        paper.authors = req.authors
    if req.affiliation is not None:
        paper.affiliation = req.affiliation
    if req.template is not None:
        paper.template = req.template
    if req.citation_style is not None:
        paper.citation_style = req.citation_style
    if req.sections is not None:
        paper.sections = [s.model_dump() for s in req.sections]
    if req.citations is not None:
        paper.citations = [c.model_dump() for c in req.citations]

    await session.commit()
    await session.refresh(paper)

    return SharedPaperResponse(
        id=paper.id,
        title=paper.title,
        authors=paper.authors,
        affiliation=paper.affiliation,
        template=paper.template,
        citation_style=paper.citation_style,
        sections=[PaperSection(**s) for s in (paper.sections or [])],
        citations=[CitationItem(**c) for c in (paper.citations or [])],
        access_mode="edit",
        can_edit=True,
        updated_at=paper.updated_at,
    )


# ----------------- AUTHENTICATED PAPER CRUD & SHARE CONTROL -----------------

@router.get("", response_model=list[PaperSummaryResponse])
async def list_papers(
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> list[PaperSummaryResponse]:
    stmt = (
        select(ResearchPaper)
        .where(ResearchPaper.user_id == current_user.id)
        .order_by(desc(ResearchPaper.updated_at))
    )
    res = await session.execute(stmt)
    papers = res.scalars().all()
    return [
        PaperSummaryResponse(
            id=p.id,
            title=p.title,
            template=p.template,
            citation_style=p.citation_style,
            word_count=_count_words(p.sections),
            share_view_enabled=p.share_view_enabled,
            share_edit_enabled=p.share_edit_enabled,
            created_at=p.created_at,
            updated_at=p.updated_at,
        )
        for p in papers
    ]


@router.post("", response_model=PaperResponse, status_code=status.HTTP_201_CREATED)
async def create_paper(
    req: PaperCreateRequest,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> PaperResponse:
    paper = ResearchPaper(
        id=f"paper_{uuid4().hex[:16]}",
        user_id=current_user.id,
        title=req.title,
        authors=req.authors or f"{current_user.first_name or ''} {current_user.last_name or ''}".strip() or current_user.email.split("@")[0],
        affiliation=req.affiliation or (current_user.workspace_name or ""),
        template=req.template,
        citation_style=req.citation_style,
        sections=[s.model_dump() for s in req.sections],
        citations=[c.model_dump() for c in req.citations],
        view_token=_new_share_token("view"),
        edit_token=_new_share_token("edit"),
        share_view_enabled=False,
        share_edit_enabled=False,
    )
    session.add(paper)
    await session.commit()
    await session.refresh(paper)
    return _serialize_paper(paper)


@router.get("/{paper_id}", response_model=PaperResponse)
async def get_paper(
    paper_id: str,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> PaperResponse:
    stmt = select(ResearchPaper).where(
        ResearchPaper.id == paper_id,
        ResearchPaper.user_id == current_user.id,
    )
    res = await session.execute(stmt)
    paper = res.scalar_one_or_none()
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")
    return _serialize_paper(paper)


@router.put("/{paper_id}", response_model=PaperResponse)
async def update_paper(
    paper_id: str,
    req: PaperUpdateRequest,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> PaperResponse:
    stmt = select(ResearchPaper).where(
        ResearchPaper.id == paper_id,
        ResearchPaper.user_id == current_user.id,
    )
    res = await session.execute(stmt)
    paper = res.scalar_one_or_none()
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")

    if req.title is not None:
        paper.title = req.title
    if req.authors is not None:
        paper.authors = req.authors
    if req.affiliation is not None:
        paper.affiliation = req.affiliation
    if req.template is not None:
        paper.template = req.template
    if req.citation_style is not None:
        paper.citation_style = req.citation_style
    if req.sections is not None:
        paper.sections = [s.model_dump() for s in req.sections]
    if req.citations is not None:
        paper.citations = [c.model_dump() for c in req.citations]

    await session.commit()
    await session.refresh(paper)
    return _serialize_paper(paper)


@router.put("/{paper_id}/share", response_model=ShareSettingsResponse)
async def update_paper_share_settings(
    paper_id: str,
    req: ShareSettingsUpdateRequest,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> ShareSettingsResponse:
    """Enable/disable View-Only or Editable sharing links, or rotate tokens to revoke access."""
    stmt = select(ResearchPaper).where(
        ResearchPaper.id == paper_id,
        ResearchPaper.user_id == current_user.id,
    )
    res = await session.execute(stmt)
    paper = res.scalar_one_or_none()
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")

    if req.share_view_enabled is not None:
        paper.share_view_enabled = req.share_view_enabled
    if req.share_edit_enabled is not None:
        paper.share_edit_enabled = req.share_edit_enabled
    if req.rotate_view_token:
        paper.view_token = _new_share_token("view")
    if req.rotate_edit_token:
        paper.edit_token = _new_share_token("edit")

    await session.commit()
    await session.refresh(paper)

    return ShareSettingsResponse(
        paper_id=paper.id,
        view_token=paper.view_token,
        edit_token=paper.edit_token,
        share_view_enabled=paper.share_view_enabled,
        share_edit_enabled=paper.share_edit_enabled,
    )


@router.delete("/{paper_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_paper(
    paper_id: str,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> None:
    stmt = select(ResearchPaper).where(
        ResearchPaper.id == paper_id,
        ResearchPaper.user_id == current_user.id,
    )
    res = await session.execute(stmt)
    paper = res.scalar_one_or_none()
    if not paper:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Paper not found.")
    await session.delete(paper)
    await session.commit()
