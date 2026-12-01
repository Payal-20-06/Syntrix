import logging
import re

from langchain_core.messages import AIMessage, HumanMessage
from langchain_openai import ChatOpenAI

from app.agent.state import ResearchState
from app.agent.tools import web_search
from app.core.config import settings
from app.agent.tools import search_uploaded_papers

logger = logging.getLogger(__name__)


def assign_source_ids(sources: list[dict]) -> list[dict]:
    """Stamp each source dict with a unique source_id (S1, S2, …) within this response.

    Idempotent: sources that already carry a source_id are kept as-is and
    still count toward the sequential numbering so IDs never collide.
    """
    stamped = []
    counter = 1
    for src in sources:
        entry = dict(src)
        if not entry.get("source_id"):
            entry["source_id"] = f"S{counter}"
        counter += 1
        # Infer provider from URL when not already set
        if not entry.get("provider"):
            url = entry.get("url") or ""
            if url.startswith("pdf://"):
                entry["provider"] = "pdf"
                page_match = re.search(r"#page=(\d+)", url)
                if page_match and not entry.get("pdf_page"):
                    entry["pdf_page"] = int(page_match.group(1))
            elif "arxiv.org" in url:
                entry["provider"] = "arxiv"
            elif "tavily" in url:
                entry["provider"] = "tavily"
            else:
                entry["provider"] = "web"
        stamped.append(entry)
    return stamped


def build_synthesis_prompt(query: str, sources: list[dict]) -> str:
    """Build a prompt that instructs the model to cite sources by their assigned IDs."""
    context = "\n\n".join(
        f"[{source['source_id']}] {source['title']}: {source.get('snippet', '')}\n{source.get('url', '')}"
        for source in sources
    )
    return (
        f"Answer this research question: {query}\n\n"
        f"Use ONLY the following sources. Cite each claim with its bracket ID, e.g. [S1].\n"
        f"Do NOT invent sources or facts not present below.\n\n"
        f"{context}\n\n"
        "Write a concise evidence-based answer. Every factual claim must include at least one citation."
    )


def build_evidence_fallback(
    query: str, sources: list[dict], synthesis_error: Exception | None = None
) -> str:
    """Build a plain-text answer directly from retrieved snippets, with no LLM involvement."""
    lines = [
        f"[{source['source_id']}] {source['title']}: {source.get('snippet', '')}"
        for source in sources
        if source.get("source_id")
    ]
    answer = f"### Research Evidence for: {query}\n\n" + "\n".join(lines)
    if synthesis_error:
        answer += "\n\n*LLM synthesis unavailable; showing retrieved evidence only.*"
    return answer


def validate_citations(answer: str, sources: list[dict]) -> str | None:
    """Check that every [Sx] citation in the answer maps to a real source_id.

    Returns None when all citations are valid.
    Returns an error message string listing the unknown IDs when validation fails.
    """
    cited_ids = set(re.findall(r"\[S(\d+)\]", answer))
    valid_ids = {src["source_id"].lstrip("S") for src in sources if src.get("source_id")}
    unknown = cited_ids - valid_ids
    if unknown:
        return f"Citation validation failed: unknown IDs [S{', S'.join(sorted(unknown))}]"
    return None


def planner_node(state: ResearchState) -> dict:
    query = state["query"].strip()
    if not query:
        return {
            "plan": [],
            "answer": "",
            "key_findings": [],
            "error": "A research query is required.",
        }

    mode = state.get("reasoning_mode") or "standard"

    if mode == "deep_think":
        plan = [
            f"Step 1 — Deconstruct '{query}' into focused sub-questions",
            "Step 2 — Retrieve literature for each sub-question",
            "Step 3 — Cross-validate sources and flag conflicting evidence",
            "Step 4 — Synthesize a cited answer from validated evidence",
        ]
    else:
        plan = [
            f"Search sources for: {query}",
            "Synthesize a concise cited answer",
        ]

    return {
        "plan": plan,
        "reasoning_mode": mode,
        "messages": [HumanMessage(content=query)],
        "error": None,
    }


def _deduplicate_sources(sources: list[dict]) -> list[dict]:
    """Preserve order while removing duplicate URLs or identical titles."""
    seen: set[str] = set()
    unique: list[dict] = []
    for src in sources:
        if not isinstance(src, dict):
            continue
        title = str(src.get("title") or "").strip()
        url = str(src.get("url") or "").strip()
        snippet = str(src.get("snippet") or "").strip()
        if not title and not url and not snippet:
            continue
        dedupe_key = url.lower() if url else title.lower()
        if dedupe_key and dedupe_key in seen:
            continue
        if dedupe_key:
            seen.add(dedupe_key)
        unique.append(src)
    return unique


def _filter_valid_prefetched(prefetched_sources: list | None) -> list[dict]:
    """Keep only well-formed prefetched source entries."""
    valid: list[dict] = []
    for src in prefetched_sources or []:
        if not isinstance(src, dict):
            continue
        title = str(src.get("title") or "").strip()
        url = str(src.get("url") or "").strip()
        snippet = str(src.get("snippet") or "").strip()
        if title and (url or snippet):
            valid.append(src)
    return _deduplicate_sources(valid)


def research_node(state: ResearchState) -> dict:
    if state.get("error"):
        return {"sources": [], "key_findings": []}

    query = state["query"].strip()
    session_id = (state.get("session_id") or "").strip()
    reasoning_mode = state.get("reasoning_mode") or "standard"
    sources: list[dict] = []

    if session_id:
        try:
            pdf_matches = search_uploaded_papers.invoke(
                {"query": query, "session_id": session_id, "top_k": 5}
            )
            if pdf_matches:
                sources.extend(pdf_matches)
        except Exception:
            logger.exception("Uploaded-paper retrieval failed for session %s", session_id)

    valid_prefetched = _filter_valid_prefetched(state.get("prefetched_sources"))
    if valid_prefetched:
        sources.extend(valid_prefetched)
    else:
        queries_to_run = [query]
        if reasoning_mode == "deep_think":
            sub_questions = _decompose_query(query)
            if len(sub_questions) > 1:
                for sub_q in sub_questions[:2]:
                    cleaned_sub = sub_q.rstrip("?").strip()
                    if cleaned_sub and cleaned_sub.lower() != query.lower():
                        queries_to_run.append(cleaned_sub)

        provider_failed = False
        for search_query in queries_to_run:
            try:
                web_sources = web_search(search_query)
                if web_sources:
                    sources.extend(web_sources)
            except Exception:
                provider_failed = True
                logger.exception("Web search failed for query=%r", search_query)

        if provider_failed and not sources:
            return {
                "sources": [],
                "key_findings": [],
                "error": "Unable to reach search providers. Please try again later.",
            }

    sources = assign_source_ids(_deduplicate_sources(sources))
    key_findings = [
        source["snippet"].strip()
        for source in sources
        if source.get("snippet")
    ][:5]
    return {"sources": sources, "key_findings": key_findings}


def synthesize_node(state: ResearchState) -> dict:
    if state.get("error"):
        return {"answer": state["error"]}

    sources = state.get("sources", [])
    key_findings = state.get("key_findings", [])
    if not sources:
        answer = "I could not find any sources for this query."
    elif settings.GROQ_API_KEY:
        model = ChatOpenAI(
            model=settings.GROQ_MODEL,
            api_key=settings.GROQ_API_KEY,
            base_url="https://api.groq.com/openai/v1",
            temperature=0.2,
        )
        prompt = build_synthesis_prompt(state["query"], sources)
        try:
            response = model.invoke([HumanMessage(content=prompt)])
            answer = str(response.content)
            # Validate that every cited [Sx] ID exists in this response's sources
            citation_error = validate_citations(answer, sources)
            if citation_error:
                logger.warning("Citation validation failed — using evidence fallback. %s", citation_error)
                answer = build_evidence_fallback(state["query"], sources)
        except Exception as exc:
            logger.exception("Research synthesis failed")
            answer = build_evidence_fallback(state["query"], sources, exc)
    else:
        answer = "\n".join(
            ["Relevant findings:", *[f"- {finding}" for finding in key_findings]]
        )

    return {
        "answer": answer,
        "messages": [AIMessage(content=answer)],
    }


def reflect_node(state: ResearchState) -> dict:
    """Deep Think Step 3 — scan sources for conflicting claims.

    Compares every pair of source snippets and records pairs where one
    snippet explicitly negates or contradicts the other using simple
    keyword heuristics.  No LLM call is made here; this is a lightweight
    structural check that runs in-process.
    """
    if state.get("error"):
        return {"conflicts": []}

    sources = state.get("sources") or []
    conflict_markers = (
        "however", "in contrast", "contradicts", "disagrees",
        "on the other hand", "unlike", "whereas", "but", "yet",
        "nevertheless", "conversely", "disputes",
    )
    conflicts: list[str] = []
    for i, src_a in enumerate(sources):
        snippet_a = (src_a.get("snippet") or "").lower()
        for src_b in sources[i + 1 :]:
            snippet_b = (src_b.get("snippet") or "").lower()
            if any(m in snippet_b for m in conflict_markers) or any(
                m in snippet_a for m in conflict_markers
            ):
                conflicts.append(
                    f"{src_a.get('source_id', '?')} vs {src_b.get('source_id', '?')}: "
                    f"potential conflict detected"
                )
    if conflicts:
        logger.info("reflect_node: %d potential conflict(s) detected", len(conflicts))
    return {"conflicts": conflicts}


def deep_think_synthesize_node(state: ResearchState) -> dict:
    """Deep Think Step 4 — decompose query into sub-questions then synthesize.

    Builds a richer prompt that:
    1. Lists the sub-questions derived from the original query.
    2. Surfaces any detected conflicts so the model can address them.
    3. Requires the model to cite every claim with a bracket ID.
    """
    if state.get("error"):
        return {"answer": state["error"]}

    query = state["query"]
    sources = state.get("sources") or []
    key_findings = state.get("key_findings") or []
    conflicts = state.get("conflicts") or []

    if not sources:
        return {
            "answer": "I could not find any sources for this query.",
            "messages": [AIMessage(content="I could not find any sources for this query.")],
        }

    # Derive sub-questions from the query (lightweight heuristic — no LLM call)
    sub_questions = _decompose_query(query)

    if not settings.GROQ_API_KEY:
        answer = "\n".join(
            ["Relevant findings:", *[f"- {f}" for f in key_findings]]
        )
        return {"answer": answer, "messages": [AIMessage(content=answer)]}

    model = ChatOpenAI(
        model=settings.GROQ_MODEL,
        api_key=settings.GROQ_API_KEY,
        base_url="https://api.groq.com/openai/v1",
        temperature=0.2,
    )
    prompt = _build_deep_think_prompt(query, sub_questions, sources, conflicts)
    try:
        response = model.invoke([HumanMessage(content=prompt)])
        answer = str(response.content)
        citation_error = validate_citations(answer, sources)
        if citation_error:
            logger.warning("deep_think_synthesize citation error: %s", citation_error)
            answer = build_evidence_fallback(query, sources)
    except Exception as exc:
        logger.exception("deep_think synthesis failed")
        answer = build_evidence_fallback(query, sources, exc)

    return {"answer": answer, "messages": [AIMessage(content=answer)]}


# ---------------------------------------------------------------------------
# Deep Think helpers (no LLM — deterministic)
# ---------------------------------------------------------------------------

def _decompose_query(query: str) -> list[str]:
    """Split a research query into focused sub-questions using punctuation and conjunctions."""
    import re
    parts = re.split(r"[,;]|\band\b|\bor\b|\bvs\.?\b", query, flags=re.IGNORECASE)
    sub_questions = [p.strip().rstrip("?") + "?" for p in parts if len(p.strip()) > 8]
    return sub_questions or [query]


def _build_deep_think_prompt(
    query: str,
    sub_questions: list[str],
    sources: list[dict],
    conflicts: list[str],
) -> str:
    """Build the deep-think synthesis prompt with sub-questions and conflict notes."""
    context = "\n\n".join(
        f"[{s['source_id']}] {s['title']}: {s.get('snippet', '')}\n{s.get('url', '')}"
        for s in sources
    )
    sub_q_block = "\n".join(f"  - {q}" for q in sub_questions)
    conflict_block = (
        "\n".join(f"  - {c}" for c in conflicts)
        if conflicts
        else "  None detected."
    )
    return (
        f"Research question: {query}\n\n"
        f"Sub-questions to address:\n{sub_q_block}\n\n"
        f"Potential conflicts in the evidence:\n{conflict_block}\n\n"
        f"Sources (cite every claim with its bracket ID, e.g. [S1]):\n{context}\n\n"
        "Write a structured, evidence-based answer that:\n"
        "1. Addresses each sub-question.\n"
        "2. Acknowledges any conflicting evidence.\n"
        "3. Cites every factual claim.\n"
        "Do NOT invent sources or facts not present above."
    )