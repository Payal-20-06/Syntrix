import io
import zipfile
import pytest

from app.core.paper_tools import (
    build_paper_docx_bytes,
    compute_text_similarity,
    format_citation,
    run_plagiarism_check,
)
from app.schemas.papers import CitationItem, PaperSection


def test_citation_formatting_all_styles():
    cit = CitationItem(
        id="c1",
        key="vaswani2017attention",
        title="Attention Is All You Need",
        authors=["Ashish Vaswani", "Noam Shazeer"],
        year=2017,
        venue="NeurIPS",
        doi="10.48550/arXiv.1706.03762",
        url="https://arxiv.org/abs/1706.03762",
    )
    apa = format_citation(cit, "apa")
    ieee = format_citation(cit, "ieee")
    mla = format_citation(cit, "mla")
    bib = format_citation(cit, "bibtex")

    assert "Vaswani, A., & Shazeer, N. (2017)." in apa
    assert "A. Vaswani, and N. Shazeer" in ieee
    assert '"Attention Is All You Need."' in mla
    assert "@article{vaswani2017attention," in bib
    assert "doi = {10.48550/arXiv.1706.03762}" in bib


def test_plagiarism_similarity_scoring():
    source = (
        "The dominant sequence transduction models are based on complex recurrent or "
        "convolutional neural networks that include an encoder and a decoder."
    )
    copied = (
        "The dominant sequence transduction models are based on complex recurrent or "
        "convolutional neural networks that include an encoder and a decoder."
    )
    original = (
        "Our empirical benchmark evaluates hybrid retrieval latency across distributed "
        "vector indices under realistic concurrent research workloads."
    )

    high_score, _ = compute_text_similarity(copied, source)
    low_score, _ = compute_text_similarity(original, source)

    assert high_score >= 85.0
    assert low_score < 20.0


@pytest.mark.asyncio
async def test_plagiarism_check_detects_uncited_reference_and_internal_duplicate(monkeypatch):
    # Disable live external HTTP calls in unit test so it runs deterministically offline
    async def _empty(*args, **kwargs):
        return []

    monkeypatch.setattr("app.core.paper_tools._fetch_arxiv", _empty)
    monkeypatch.setattr("app.core.paper_tools._fetch_crossref", _empty)
    monkeypatch.setattr("app.core.paper_tools._fetch_tavily_snippets", _empty)

    copied_sentence = (
        "Multi-agent retrieval frameworks significantly reduce factual hallucinations "
        "when combined with strict citation verification pipelines across academic domains."
    )
    sections = [
        PaperSection(id="intro", title="Introduction", content=copied_sentence),
        PaperSection(
            id="disc",
            title="Discussion",
            content=copied_sentence + " Additional novel commentary explores deployment budgets.",
        ),
    ]
    citations = [
        CitationItem(
            id="c1",
            key="doe2025multiagent",
            title="Multi-Agent Retrieval Verification",
            authors=["Jane Doe"],
            year=2025,
            abstract=copied_sentence,
        )
    ]

    result = await run_plagiarism_check("Test Paper", sections, citations)
    assert result.total_sentences_checked >= 2
    assert result.flagged_count >= 1
    assert result.similarity_score > 20.0
    assert result.originality_score < 80.0
    assert any(m.risk_level == "high" for m in result.matches)


def test_docx_exporter_produces_valid_word_package():
    sections = [
        PaperSection(id="abs", title="Abstract", content="We introduce **Syntrix** for *grounded* research."),
        PaperSection(
            id="res",
            title="Results",
            content="| Model | Accuracy |\n|---|---|\n| Syntrix | 94.2% |\n\n- Improved citation precision.",
        ),
    ]
    citations = [
        CitationItem(
            id="c1",
            key="smith2026syntrix",
            title="Grounded Research Agents",
            authors=["Alice Smith"],
            year=2026,
            venue="ACL",
        )
    ]

    raw = build_paper_docx_bytes(
        title="Evaluating Research Agents",
        authors="Payal Maina",
        affiliation="Syntrix Lab",
        template="ieee",
        citation_style="ieee",
        sections=sections,
        citations=citations,
    )
    assert len(raw) > 500
    with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
        names = set(zf.namelist())
        assert "[Content_Types].xml" in names
        assert "word/document.xml" in names
        doc_xml = zf.read("word/document.xml").decode("utf-8")
        assert "Evaluating Research Agents" in doc_xml
        assert "<w:tbl>" in doc_xml
        assert "Grounded Research Agents" in doc_xml


@pytest.mark.asyncio
async def test_shared_paper_view_only_vs_editable_permissions():
    from datetime import datetime, timezone
    from types import SimpleNamespace
    from httpx import ASGITransport, AsyncClient
    from app.db.session import get_session
    from app.main import app

    fake_paper = SimpleNamespace(
        id="paper_test123",
        user_id=1,
        title="Shared Paper Title",
        authors="Payal Maina",
        affiliation="Syntrix Lab",
        template="ieee",
        citation_style="ieee",
        sections=[{"id": "abstract", "title": "Abstract", "content": "Initial abstract.", "guidance": None}],
        citations=[],
        view_token="view_secret_read_only",
        edit_token="edit_secret_collab",
        share_view_enabled=True,
        share_edit_enabled=True,
        created_at=datetime.now(timezone.utc),
        updated_at=datetime.now(timezone.utc),
    )

    class _FakeResult:
        def __init__(self, obj):
            self._obj = obj

        def scalar_one_or_none(self):
            return self._obj

    class _FakeSession:
        async def execute(self, stmt):
            sql_str = str(stmt)
            # Match token passed in query parameters
            params = stmt.compile().params
            token_vals = set(params.values())
            if fake_paper.view_token in token_vals or fake_paper.edit_token in token_vals:
                return _FakeResult(fake_paper)
            return _FakeResult(None)

        async def commit(self):
            pass

        async def refresh(self, obj):
            obj.updated_at = datetime.now(timezone.utc)

    async def _override_session():
        yield _FakeSession()

    app.dependency_overrides[get_session] = _override_session
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. View-only token can read with can_edit=False
            r_view = await client.get(f"/api/papers/shared/{fake_paper.view_token}")
            assert r_view.status_code == 200
            data_view = r_view.json()
            assert data_view["access_mode"] == "view"
            assert data_view["can_edit"] is False
            assert "edit_token" not in data_view

            # 2. View-only token is STRICTLY blocked from editing (403)
            r_view_put = await client.put(
                f"/api/papers/shared/{fake_paper.view_token}",
                json={"title": "Hacked Title"},
            )
            assert r_view_put.status_code == 403
            assert fake_paper.title == "Shared Paper Title"

            # 3. Editable token can read with can_edit=True AND save edits (200)
            r_edit = await client.get(f"/api/papers/shared/{fake_paper.edit_token}")
            assert r_edit.status_code == 200
            assert r_edit.json()["can_edit"] is True

            r_edit_put = await client.put(
                f"/api/papers/shared/{fake_paper.edit_token}",
                json={"title": "Collaboratively Updated Title"},
            )
            assert r_edit_put.status_code == 200
            assert r_edit_put.json()["title"] == "Collaboratively Updated Title"

            # 4. Disabling editable sharing blocks edit token immediately (403)
            fake_paper.share_edit_enabled = False
            r_disabled = await client.get(f"/api/papers/shared/{fake_paper.edit_token}")
            assert r_disabled.status_code == 403
    finally:
        app.dependency_overrides.pop(get_session, None)

