"""
Academic Paper Writing Tools:
- CrossRef, arXiv, and Semantic Scholar citation lookup (by title or DOI)
- APA, IEEE, MLA, and BibTeX bibliography formatting
- Real multi-source Plagiarism & Originality Checker (shingle overlap + sequence similarity)
- Zero-dependency OOXML (.docx) document exporter
"""

from __future__ import annotations

import asyncio
import difflib
import io
import logging
import re
import xml.etree.ElementTree as ET
import zipfile
from typing import Any
from urllib.parse import quote
from xml.sax.saxutils import escape as xml_escape

import httpx

from app.core.config import settings
from app.schemas.papers import (
    CitationItem,
    CitationSearchResult,
    PaperSection,
    PlagiarismCheckResponse,
    PlagiarismMatch,
)

logger = logging.getLogger(__name__)

DOI_RE = re.compile(r"(10\.\d{4,9}/[-._;()/:A-Za-z0-9]+)", re.IGNORECASE)
TAG_RE = re.compile(r"<[^>]+>")
STOP_WORDS = {
    "the", "and", "for", "that", "with", "this", "from", "are", "was", "were",
    "have", "has", "had", "not", "but", "can", "also", "into", "their", "they",
    "such", "these", "those", "which", "where", "when", "while", "using", "used",
    "between", "through", "about", "more", "most", "other", "than", "been", "being",
}


def _strip_html(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", TAG_RE.sub(" ", text)).strip()


def _make_cite_key(authors: list[str], year: int | None, title: str) -> str:
    surname = "author"
    if authors:
        first = authors[0].strip()
        parts = first.replace(",", " ").split()
        if parts:
            surname = re.sub(r"[^a-zA-Z0-9]", "", parts[-1] if "," not in first else parts[0]).lower() or "author"
    year_str = str(year) if year else "nd"
    words = [re.sub(r"[^a-zA-Z0-9]", "", w).lower() for w in title.split()]
    topic_word = next((w for w in words if len(w) > 3 and w not in STOP_WORDS), "paper")
    return f"{surname}{year_str}{topic_word}"[:48]


def _format_author_apa(name: str) -> str:
    parts = [p for p in name.strip().split() if p]
    if len(parts) <= 1:
        return name.strip()
    last = parts[-1]
    initials = " ".join(f"{p[0].upper()}." for p in parts[:-1] if p)
    return f"{last}, {initials}"


def _format_author_ieee(name: str) -> str:
    parts = [p for p in name.strip().split() if p]
    if len(parts) <= 1:
        return name.strip()
    last = parts[-1]
    initials = " ".join(f"{p[0].upper()}." for p in parts[:-1] if p)
    return f"{initials} {last}"


def format_citation(item: CitationItem | dict[str, Any], style: str) -> str:
    title = item["title"] if isinstance(item, dict) else item.title
    authors = (item.get("authors") if isinstance(item, dict) else item.authors) or []
    year = item.get("year") if isinstance(item, dict) else item.year
    venue = item.get("venue") if isinstance(item, dict) else item.venue
    doi = item.get("doi") if isinstance(item, dict) else item.doi
    url = item.get("url") if isinstance(item, dict) else item.url
    key = (item.get("key") if isinstance(item, dict) else item.key) or _make_cite_key(authors, year, title)

    year_str = str(year) if year else "n.d."
    venue_str = venue or "Preprint"
    doi_url = f"https://doi.org/{doi}" if doi else (url or "")

    style_norm = style.lower()
    if style_norm == "apa":
        if not authors:
            auth_str = "Unknown Author"
        elif len(authors) == 1:
            auth_str = _format_author_apa(authors[0])
        elif len(authors) <= 5:
            formatted = [_format_author_apa(a) for a in authors]
            auth_str = ", ".join(formatted[:-1]) + f", & {formatted[-1]}"
        else:
            auth_str = f"{_format_author_apa(authors[0])}, et al."
        tail = f" {doi_url}" if doi_url else ""
        return f"{auth_str} ({year_str}). {title}. {venue_str}.{tail}".strip()

    if style_norm == "mla":
        if not authors:
            auth_str = "Unknown Author"
        elif len(authors) == 1:
            parts = authors[0].split()
            auth_str = f"{parts[-1]}, {' '.join(parts[:-1])}" if len(parts) > 1 else authors[0]
        elif len(authors) == 2:
            parts = authors[0].split()
            first = f"{parts[-1]}, {' '.join(parts[:-1])}" if len(parts) > 1 else authors[0]
            auth_str = f"{first}, and {authors[1]}"
        else:
            parts = authors[0].split()
            first = f"{parts[-1]}, {' '.join(parts[:-1])}" if len(parts) > 1 else authors[0]
            auth_str = f"{first}, et al."
        tail = f" {doi_url}." if doi_url else ""
        return f'{auth_str}. "{title}." {venue_str}, {year_str}.{tail}'.strip()

    if style_norm == "bibtex":
        bib_authors = " and ".join(authors) if authors else "Unknown Author"
        lines = [
            f"@article{{{key},",
            f"  title = {{{title}}},",
            f"  author = {{{bib_authors}}},",
            f"  journal = {{{venue_str}}},",
            f"  year = {{{year_str}}},",
        ]
        if doi:
            lines.append(f"  doi = {{{doi}}},")
        if url and not doi:
            lines.append(f"  url = {{{url}}},")
        lines.append("}")
        return "\n".join(lines)

    # Default: IEEE
    if not authors:
        auth_str = "Unknown Author"
    elif len(authors) <= 3:
        formatted = [_format_author_ieee(a) for a in authors]
        auth_str = ", ".join(formatted[:-1]) + (f", and {formatted[-1]}" if len(formatted) > 1 else formatted[0])
    else:
        auth_str = f"{_format_author_ieee(authors[0])} et al."
    doi_part = f", doi: {doi}" if doi else (f". [Online]. Available: {url}" if url else "")
    return f'{auth_str}, "{title}," {venue_str}, {year_str}{doi_part}.'


def _to_citation_search_result(raw: dict[str, Any], idx: int) -> CitationSearchResult:
    title = (raw.get("title") or "Untitled Work").strip()
    authors = [a.strip() for a in (raw.get("authors") or []) if a and a.strip()][:8]
    year = raw.get("year")
    venue = raw.get("venue")
    doi = raw.get("doi")
    url = raw.get("url")
    source = raw.get("source") or "crossref"
    abstract = raw.get("abstract")
    key = _make_cite_key(authors, year, title)
    item_dict = {
        "key": key,
        "title": title,
        "authors": authors,
        "year": year,
        "venue": venue,
        "doi": doi,
        "url": url,
    }
    return CitationSearchResult(
        id=f"cit_{source}_{idx}_{key[:16]}",
        key=key,
        title=title,
        authors=authors,
        year=year,
        venue=venue,
        doi=doi,
        url=url,
        source=source,
        abstract=abstract[:600] if abstract else None,
        formatted_apa=format_citation(item_dict, "apa"),
        formatted_ieee=format_citation(item_dict, "ieee"),
        formatted_mla=format_citation(item_dict, "mla"),
        formatted_bibtex=format_citation(item_dict, "bibtex"),
    )


async def _fetch_crossref(client: httpx.AsyncClient, query: str, limit: int = 5) -> list[dict[str, Any]]:
    headers = {"User-Agent": "SyntrixResearchAgent/1.0 (mailto:research@syntrix.app)"}
    doi_match = DOI_RE.search(query.strip())
    items: list[dict[str, Any]] = []
    try:
        if doi_match:
            doi = doi_match.group(1).rstrip(".,)")
            resp = await client.get(f"https://api.crossref.org/works/{quote(doi, safe='')}", headers=headers)
            if resp.status_code == 200:
                msg = resp.json().get("message", {})
                items = [msg]
        if not items:
            resp = await client.get(
                "https://api.crossref.org/works",
                params={"query": query, "rows": limit},
                headers=headers,
            )
            if resp.status_code == 200:
                items = resp.json().get("message", {}).get("items", [])
    except Exception as exc:
        logger.debug("CrossRef lookup skipped: %s", exc)
        return []

    parsed: list[dict[str, Any]] = []
    for entry in items:
        titles = entry.get("title") or []
        title = _strip_html(titles[0]) if titles else ""
        if not title:
            continue
        authors = []
        for a in entry.get("author") or []:
            given = (a.get("given") or "").strip()
            family = (a.get("family") or "").strip()
            full = f"{given} {family}".strip()
            if full:
                authors.append(full)
        year = None
        for date_field in ("published-print", "published-online", "issued", "created"):
            parts = entry.get(date_field, {}).get("date-parts") or []
            if parts and parts[0] and isinstance(parts[0][0], int):
                year = parts[0][0]
                break
        containers = entry.get("container-title") or []
        venue = _strip_html(containers[0]) if containers else entry.get("publisher")
        doi = entry.get("DOI")
        url = entry.get("URL") or (f"https://doi.org/{doi}" if doi else None)
        abstract = _strip_html(entry.get("abstract"))
        parsed.append(
            {
                "title": title,
                "authors": authors,
                "year": year,
                "venue": venue,
                "doi": doi,
                "url": url,
                "source": "crossref",
                "abstract": abstract or None,
            }
        )
    return parsed


async def _fetch_arxiv(client: httpx.AsyncClient, query: str, limit: int = 4) -> list[dict[str, Any]]:
    try:
        clean_q = re.sub(r"[^\w\s-]", " ", query).strip()
        if not clean_q:
            return []
        resp = await client.get(
            "https://export.arxiv.org/api/query",
            params={"search_query": f"all:{clean_q}", "start": 0, "max_results": limit},
            headers={"User-Agent": "SyntrixResearchAgent/1.0"},
        )
        if resp.status_code != 200:
            return []
        root = ET.fromstring(resp.text)
        ns = {"atom": "http://www.w3.org/2005/Atom"}
        results: list[dict[str, Any]] = []
        for entry in root.findall("atom:entry", ns):
            title_el = entry.find("atom:title", ns)
            title = re.sub(r"\s+", " ", (title_el.text or "")).strip() if title_el is not None else ""
            if not title:
                continue
            authors = [
                (a.find("atom:name", ns).text or "").strip()
                for a in entry.findall("atom:author", ns)
                if a.find("atom:name", ns) is not None and a.find("atom:name", ns).text
            ]
            published = entry.find("atom:published", ns)
            year = int(published.text[:4]) if published is not None and published.text and published.text[:4].isdigit() else None
            id_el = entry.find("atom:id", ns)
            url = (id_el.text or "").strip() if id_el is not None else None
            summary_el = entry.find("atom:summary", ns)
            abstract = re.sub(r"\s+", " ", (summary_el.text or "")).strip() if summary_el is not None else None
            results.append(
                {
                    "title": title,
                    "authors": authors,
                    "year": year,
                    "venue": "arXiv",
                    "doi": None,
                    "url": url,
                    "source": "arxiv",
                    "abstract": abstract,
                }
            )
        return results
    except Exception as exc:
        logger.debug("arXiv lookup skipped: %s", exc)
        return []


async def _fetch_semantic_scholar(client: httpx.AsyncClient, query: str, limit: int = 4) -> list[dict[str, Any]]:
    try:
        resp = await client.get(
            "https://api.semanticscholar.org/graph/v1/paper/search",
            params={
                "query": query,
                "limit": limit,
                "fields": "title,authors,year,venue,externalIds,url,abstract",
            },
            headers={"User-Agent": "SyntrixResearchAgent/1.0"},
        )
        if resp.status_code != 200:
            return []
        data = resp.json().get("data") or []
        results: list[dict[str, Any]] = []
        for item in data:
            title = (item.get("title") or "").strip()
            if not title:
                continue
            authors = [a.get("name", "").strip() for a in (item.get("authors") or []) if a.get("name")]
            ext_ids = item.get("externalIds") or {}
            doi = ext_ids.get("DOI")
            results.append(
                {
                    "title": title,
                    "authors": authors,
                    "year": item.get("year"),
                    "venue": item.get("venue") or "Semantic Scholar",
                    "doi": doi,
                    "url": item.get("url") or (f"https://doi.org/{doi}" if doi else None),
                    "source": "semantic_scholar",
                    "abstract": _strip_html(item.get("abstract")) or None,
                }
            )
        return results
    except Exception as exc:
        logger.debug("Semantic Scholar lookup skipped: %s", exc)
        return []


async def search_academic_citations(query: str, limit: int = 10) -> list[CitationSearchResult]:
    q = query.strip()
    if not q:
        return []

    async with httpx.AsyncClient(timeout=httpx.Timeout(8.0, connect=4.0), follow_redirects=True) as client:
        crossref_res, arxiv_res, s2_res = await asyncio.gather(
            _fetch_crossref(client, q, limit=5),
            _fetch_arxiv(client, q, limit=4),
            _fetch_semantic_scholar(client, q, limit=4),
            return_exceptions=False,
        )

    merged: list[dict[str, Any]] = []
    seen_titles: set[str] = set()
    for bucket in (crossref_res, s2_res, arxiv_res):
        for item in bucket:
            norm = re.sub(r"[^a-z0-9]", "", item["title"].lower())
            if not norm or norm in seen_titles:
                continue
            seen_titles.add(norm)
            merged.append(item)
            if len(merged) >= limit:
                break
        if len(merged) >= limit:
            break

    return [_to_citation_search_result(item, idx) for idx, item in enumerate(merged)]


# ==========================================================================
# PLAGIARISM & ORIGINALITY CHECKER
# ==========================================================================

def _normalize_tokens(text: str) -> list[str]:
    clean = re.sub(r"\$\$[\s\S]*?\$\$|\$[^$\n]+\$", " ", text)
    clean = re.sub(r"```[\s\S]*?```", " ", clean)
    clean = re.sub(r"[^a-zA-Z0-9\s]", " ", clean.lower())
    return [tok for tok in clean.split() if len(tok) > 1]


def _extract_candidate_sentences(sections: list[PaperSection]) -> list[tuple[str, str, str]]:
    """Return list of (section_id, section_title, sentence) for prose sentences >= 9 words."""
    candidates: list[tuple[str, str, str]] = []
    for sec in sections:
        if sec.title.strip().lower() in {"references", "bibliography"}:
            continue
        text = re.sub(r"```[\s\S]*?```", " ", sec.content or "")
        text = re.sub(r"\$\$[\s\S]*?\$\$", " ", text)
        text = re.sub(r"^\s*#+\s.*$", " ", text, flags=re.MULTILINE)
        text = re.sub(r"^\s*\|.*\|\s*$", " ", text, flags=re.MULTILINE)
        raw_sentences = re.split(r"(?<=[.!?])\s+|\n+", text)
        for sent in raw_sentences:
            cleaned = re.sub(r"\s+", " ", sent).strip(" -*•\t")
            words = _normalize_tokens(cleaned)
            if len(words) >= 9:
                candidates.append((sec.id, sec.title, cleaned[:420]))
    return candidates


def compute_text_similarity(sentence: str, reference_text: str) -> tuple[float, str]:
    """
    Compute robust similarity score in [0, 100] combining:
    - 4-gram shingle containment (exact phrase copying)
    - SequenceMatcher longest-block + overall ratio against sliding window
    Returns (similarity_percent, best_matching_excerpt).
    """
    s_tokens = _normalize_tokens(sentence)
    r_tokens = _normalize_tokens(reference_text)
    if len(s_tokens) < 5 or len(r_tokens) < 5:
        return 0.0, ""

    # 1. 4-gram shingle containment
    n = 4
    s_shingles = {tuple(s_tokens[i : i + n]) for i in range(len(s_tokens) - n + 1)}
    r_shingles = {tuple(r_tokens[i : i + n]) for i in range(len(r_tokens) - n + 1)}
    shingle_overlap = (len(s_shingles & r_shingles) / len(s_shingles)) if s_shingles else 0.0

    # 2. Content-word overlap (ignoring stop words)
    s_content = {t for t in s_tokens if t not in STOP_WORDS and len(t) > 2}
    r_content = {t for t in r_tokens if t not in STOP_WORDS and len(t) > 2}
    content_overlap = (len(s_content & r_content) / len(s_content)) if s_content else 0.0

    # 3. Best sliding window SequenceMatcher against reference sentences
    ref_sents = re.split(r"(?<=[.!?])\s+", reference_text)
    best_seq = 0.0
    best_excerpt = reference_text[:240]
    s_joined = " ".join(s_tokens)
    for r_sent in ref_sents:
        r_clean = " ".join(_normalize_tokens(r_sent))
        if len(r_clean) < 16:
            continue
        ratio = difflib.SequenceMatcher(None, s_joined, r_clean).ratio()
        if ratio > best_seq:
            best_seq = ratio
            best_excerpt = r_sent.strip()[:260]

    # Weighted composite favoring exact 4-gram copying & high sequence alignment
    combined = max(
        shingle_overlap * 100.0,
        (0.55 * shingle_overlap + 0.30 * best_seq + 0.15 * content_overlap) * 100.0,
        best_seq * 92.0 if best_seq >= 0.55 else 0.0,
    )
    return round(min(100.0, combined), 1), best_excerpt


async def _fetch_tavily_snippets(client: httpx.AsyncClient, query: str) -> list[dict[str, Any]]:
    api_key = (settings.TAVILY_API_KEY or "").strip()
    if not api_key:
        return []
    try:
        resp = await client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": api_key,
                "query": query[:240],
                "search_depth": "basic",
                "max_results": 3,
                "include_raw_content": False,
            },
        )
        if resp.status_code != 200:
            return []
        out = []
        for item in resp.json().get("results") or []:
            out.append(
                {
                    "title": item.get("title") or "Web Source",
                    "url": item.get("url"),
                    "doi": None,
                    "provider": "web",
                    "text": item.get("content") or "",
                }
            )
        return out
    except Exception as exc:
        logger.debug("Tavily plagiarism check skipped: %s", exc)
        return []


async def run_plagiarism_check(
    title: str,
    sections: list[PaperSection],
    citations: list[CitationItem],
) -> PlagiarismCheckResponse:
    all_text = " ".join(s.content for s in sections)
    total_words = len(_normalize_tokens(all_text))
    candidates = _extract_candidate_sentences(sections)

    if not candidates:
        return PlagiarismCheckResponse(
            originality_score=100.0,
            similarity_score=0.0,
            total_words=total_words,
            total_sentences_checked=0,
            flagged_count=0,
            matches=[],
            summary="Add at least one full paragraph (9+ words per sentence) to run an originality check.",
        )

    # Evenly sample up to 8 high-signal sentences across sections for fast, bounded latency
    max_checks = 8
    if len(candidates) > max_checks:
        step = len(candidates) / max_checks
        sampled = [candidates[int(i * step)] for i in range(max_checks)]
    else:
        sampled = candidates

    cited_dois = {(c.doi or "").lower().strip() for c in citations if c.doi}
    cited_titles = {re.sub(r"[^a-z0-9]", "", c.title.lower()) for c in citations if c.title}

    matches: list[PlagiarismMatch] = []

    # 1. Check against external academic & web sources concurrently (bounded semaphore)
    sem = asyncio.Semaphore(4)

    async def _check_sentence(
        client: httpx.AsyncClient, sec_id: str, sec_title: str, sentence: str
    ) -> PlagiarismMatch | None:
        async with sem:
            query_words = [w for w in _normalize_tokens(sentence) if w not in STOP_WORDS][:12]
            search_q = " ".join(query_words) if query_words else sentence[:140]
            arxiv_items, crossref_items, web_items = await asyncio.gather(
                _fetch_arxiv(client, search_q, limit=3),
                _fetch_crossref(client, search_q, limit=3),
                _fetch_tavily_snippets(client, sentence[:200]),
            )

            corpus: list[dict[str, Any]] = []
            for item in arxiv_items:
                if item.get("abstract"):
                    corpus.append(
                        {
                            "title": item["title"],
                            "url": item.get("url"),
                            "doi": item.get("doi"),
                            "provider": "arXiv",
                            "text": f"{item['title']}. {item['abstract']}",
                        }
                    )
            for item in crossref_items:
                if item.get("abstract") or item.get("title"):
                    corpus.append(
                        {
                            "title": item["title"],
                            "url": item.get("url"),
                            "doi": item.get("doi"),
                            "provider": "CrossRef",
                            "text": f"{item['title']}. {item.get('abstract') or ''}",
                        }
                    )
            corpus.extend(web_items)

            # Also check against attached citation abstracts (detects uncited copy-paste from reference notes)
            for cit in citations:
                if cit.abstract:
                    corpus.append(
                        {
                            "title": cit.title,
                            "url": cit.url,
                            "doi": cit.doi,
                            "provider": "Saved Reference",
                            "text": cit.abstract,
                        }
                    )

            best_score = 0.0
            best_source: dict[str, Any] | None = None
            best_excerpt = ""
            for entry in corpus:
                score, excerpt = compute_text_similarity(sentence, entry.get("text") or "")
                if score > best_score:
                    best_score = score
                    best_source = entry
                    best_excerpt = excerpt

            if best_source and best_score >= 24.0:
                doi_norm = (best_source.get("doi") or "").lower().strip()
                title_norm = re.sub(r"[^a-z0-9]", "", (best_source.get("title") or "").lower())
                already_cited = bool(
                    (doi_norm and doi_norm in cited_dois)
                    or (title_norm and title_norm in cited_titles)
                    or re.search(r"\[\d+\]|\([A-Z][a-z]+.*?\d{4}\)", sentence)
                )
                risk: str = "high" if best_score >= 58.0 else ("medium" if best_score >= 38.0 else "low")
                return PlagiarismMatch(
                    section_id=sec_id,
                    section_title=sec_title,
                    sentence=sentence,
                    similarity_percent=best_score,
                    risk_level=risk,  # type: ignore[arg-type]
                    source_title=best_source.get("title") or "External Source",
                    source_url=best_source.get("url"),
                    source_doi=best_source.get("doi"),
                    source_provider=best_source.get("provider") or "academic",
                    matched_excerpt=best_excerpt or sentence[:180],
                    already_cited=already_cited,
                )
            return None

    async with httpx.AsyncClient(timeout=httpx.Timeout(8.0, connect=4.0), follow_redirects=True) as client:
        checked = await asyncio.gather(
            *[_check_sentence(client, sec_id, sec_title, sent) for sec_id, sec_title, sent in sampled]
        )

    for item in checked:
        if item is not None:
            matches.append(item)

    # 2. Internal self-duplication check across different sections
    for i in range(len(candidates)):
        for j in range(i + 1, len(candidates)):
            if candidates[i][0] == candidates[j][0]:
                continue
            dup_score, _ = compute_text_similarity(candidates[i][2], candidates[j][2])
            if dup_score >= 72.0:
                matches.append(
                    PlagiarismMatch(
                        section_id=candidates[j][0],
                        section_title=candidates[j][1],
                        sentence=candidates[j][2],
                        similarity_percent=dup_score,
                        risk_level="medium",
                        source_title=f"Internal duplicate ({candidates[i][1]})",
                        source_url=None,
                        source_doi=None,
                        source_provider="Self-Check",
                        matched_excerpt=candidates[i][2][:220],
                        already_cited=True,
                    )
                )
                break

    matches.sort(key=lambda m: m.similarity_percent, reverse=True)

    # Compute weighted overall similarity across checked sentences
    total_checked = len(sampled)
    weighted_sum = sum(m.similarity_percent for m in matches[:total_checked])
    similarity_score = round(min(100.0, weighted_sum / max(1, total_checked)), 1)
    originality_score = round(max(0.0, 100.0 - similarity_score), 1)

    high_count = sum(1 for m in matches if m.risk_level == "high")
    if not matches:
        summary = f"Excellent originality ({originality_score}%). No significant overlaps found across {total_checked} checked passages."
    elif high_count > 0:
        summary = f"Found {len(matches)} overlapping passage(s) ({high_count} high-similarity). Paraphrase or cite flagged lines before submission."
    else:
        summary = f"Good originality ({originality_score}%) with {len(matches)} minor/moderate overlap(s). Review citations for accuracy."

    return PlagiarismCheckResponse(
        originality_score=originality_score,
        similarity_score=similarity_score,
        total_words=total_words,
        total_sentences_checked=total_checked,
        flagged_count=len(matches),
        matches=matches,
        summary=summary,
    )


# ==========================================================================
# ZERO-DEPENDENCY OOXML (.DOCX) EXPORTER
# ==========================================================================

def _w_paragraph(text: str, style: str | None = None, align: str | None = None, bold: bool = False, italic: bool = False) -> str:
    ppr_parts: list[str] = []
    if style:
        ppr_parts.append(f'<w:pStyle w:val="{xml_escape(style)}"/>')
    if align:
        ppr_parts.append(f'<w:jc w:val="{xml_escape(align)}"/>')
    ppr = f"<w:pPr>{''.join(ppr_parts)}</w:pPr>" if ppr_parts else ""

    # Support inline **bold** and *italic* segments cleanly
    tokens = re.split(r"(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)", text)
    runs: list[str] = []
    for tok in tokens:
        if not tok:
            continue
        r_bold = bold
        r_italic = italic
        r_mono = False
        content = tok
        if tok.startswith("**") and tok.endswith("**") and len(tok) > 4:
            r_bold = True
            content = tok[2:-2]
        elif tok.startswith("*") and tok.endswith("*") and len(tok) > 2:
            r_italic = True
            content = tok[1:-1]
        elif tok.startswith("`") and tok.endswith("`") and len(tok) > 2:
            r_mono = True
            content = tok[1:-1]
        rpr_parts: list[str] = []
        if r_bold:
            rpr_parts.append("<w:b/>")
        if r_italic:
            rpr_parts.append("<w:i/>")
        if r_mono:
            rpr_parts.append('<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>')
        rpr = f"<w:rPr>{''.join(rpr_parts)}</w:rPr>" if rpr_parts else ""
        runs.append(f'<w:r>{rpr}<w:t xml:space="preserve">{xml_escape(content)}</w:t></w:r>')

    return f"<w:p>{ppr}{''.join(runs)}</w:p>"


def _w_table(rows: list[list[str]]) -> str:
    if not rows:
        return ""
    tbl_pr = (
        "<w:tblPr>"
        '<w:tblW w:w="0" w:type="auto"/>'
        "<w:tblBorders>"
        '<w:top w:val="single" w:sz="4" w:space="0" w:color="444444"/>'
        '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="444444"/>'
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>'
        "</w:tblBorders>"
        "</w:tblPr>"
    )
    xml_rows: list[str] = []
    for r_idx, row in enumerate(rows):
        cells = []
        for cell in row:
            cells.append(f"<w:tc>{_w_paragraph(cell.strip(), bold=(r_idx == 0))}</w:tc>")
        xml_rows.append(f"<w:tr>{''.join(cells)}</w:tr>")
    return f"<w:tbl>{tbl_pr}{''.join(xml_rows)}</w:tbl>"


def _markdown_to_word_blocks(content: str) -> list[str]:
    blocks: list[str] = []
    lines = (content or "").splitlines()
    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        if not line.strip():
            i += 1
            continue
        # Code block
        if line.strip().startswith("```"):
            code_lines: list[str] = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i])
                i += 1
            i += 1
            if code_lines:
                blocks.append(_w_paragraph("\n".join(code_lines)))
            continue
        # Markdown table
        if "|" in line and i + 1 < len(lines) and re.match(r"^\s*\|?[\s:-]+\|", lines[i + 1]):
            table_rows: list[list[str]] = []
            header = [c.strip() for c in line.strip().strip("|").split("|")]
            table_rows.append(header)
            i += 2
            while i < len(lines) and "|" in lines[i] and lines[i].strip():
                row = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                table_rows.append(row)
                i += 1
            blocks.append(_w_table(table_rows))
            continue
        # Subheadings
        if line.startswith("### "):
            blocks.append(_w_paragraph(line[4:].strip(), style="Heading3"))
        elif line.startswith("## "):
            blocks.append(_w_paragraph(line[3:].strip(), style="Heading2"))
        elif line.startswith("# "):
            blocks.append(_w_paragraph(line[2:].strip(), style="Heading1"))
        elif re.match(r"^\s*[-*]\s+", line):
            bullet_text = re.sub(r"^\s*[-*]\s+", "• ", line)
            blocks.append(_w_paragraph(bullet_text))
        else:
            blocks.append(_w_paragraph(line))
        i += 1
    return blocks


def build_paper_docx_bytes(
    title: str,
    authors: str,
    affiliation: str,
    template: str,
    citation_style: str,
    sections: list[PaperSection],
    citations: list[CitationItem],
) -> bytes:
    """Generate a valid Microsoft Word (.docx) package using only Python stdlib."""
    body_blocks: list[str] = []
    body_blocks.append(_w_paragraph(title or "Untitled Research Paper", style="Title", align="center", bold=True))
    if authors.strip():
        body_blocks.append(_w_paragraph(authors.strip(), align="center"))
    if affiliation.strip():
        body_blocks.append(_w_paragraph(affiliation.strip(), align="center", italic=True))
    body_blocks.append(_w_paragraph(f"Format: {template.upper()} · Citation Style: {citation_style.upper()}", align="center", italic=True))
    body_blocks.append(_w_paragraph(""))

    for idx, sec in enumerate(sections, start=1):
        heading = sec.title
        if template == "ieee" and sec.title.lower() not in {"abstract", "references"}:
            heading = f"{idx}. {sec.title.upper()}"
        body_blocks.append(_w_paragraph(heading, style="Heading1", bold=True))
        if sec.content.strip():
            body_blocks.extend(_markdown_to_word_blocks(sec.content))
        body_blocks.append(_w_paragraph(""))

    if citations:
        body_blocks.append(_w_paragraph("References", style="Heading1", bold=True))
        for idx, cit in enumerate(citations, start=1):
            formatted = format_citation(cit, citation_style)
            prefix = f"[{idx}] " if citation_style == "ieee" else ""
            body_blocks.append(_w_paragraph(f"{prefix}{formatted}"))

    document_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body>"
        f"{''.join(body_blocks)}"
        '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>'
        '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>'
        "</w:body></w:document>"
    )

    styles_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        '<w:docDefaults><w:rPrDefault><w:rPr>'
        '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/>'
        '<w:sz w:val="22"/>'
        "</w:rPr></w:rPrDefault></w:docDefaults>"
        '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/>'
        '<w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>'
        '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/>'
        '<w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>'
        '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/>'
        '<w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>'
        '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/>'
        '<w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>'
        "</w:styles>"
    )

    content_types_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        "</Types>"
    )

    root_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        "</Relationships>"
    )

    doc_rels_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        "</Relationships>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types_xml)
        zf.writestr("_rels/.rels", root_rels_xml)
        zf.writestr("word/_rels/document.xml.rels", doc_rels_xml)
        zf.writestr("word/document.xml", document_xml)
        zf.writestr("word/styles.xml", styles_xml)
    return buf.getvalue()
