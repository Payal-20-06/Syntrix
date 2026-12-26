import logging
from typing import Any

from langchain_core.tools import tool
from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.core.config import settings
from app.core.vector_store import (
    CHROMA_DIR,
    delete_pdf_chunks,
    get_shared_http_session,
    has_session_pdf_chunks,
    query_pdf_chunks,
    upsert_pdf_chunks,
)

logger = logging.getLogger(__name__)

_text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=1000,
    chunk_overlap=150,
    separators=["\n\n", "\n", ". ", " ", ""],
)


class SearchProviderError(RuntimeError):
    """Raised when an external search provider fails rather than returning empty results."""


def delete_pdf_document(session_id: str, filename: str) -> None:
    """Remove indexed PDF chunks for a single file within a session."""
    if not session_id or not filename:
        return
    delete_pdf_chunks(session_id, filename=filename)


def delete_session_pdf_chunks(session_id: str) -> None:
    """Remove all indexed PDF chunks belonging to one chat session."""
    if not session_id:
        return
    delete_pdf_chunks(session_id)


def session_has_pdf_documents(session_id: str) -> bool:
    """Return whether a session has any indexed PDF chunks."""
    if not session_id:
        return False
    return has_session_pdf_chunks(session_id)


def index_pdf_document(session_id: str, filename: str, pages: list[dict[str, Any]]) -> int:
    """Chunk extracted PDF pages and upsert embeddings into Pinecone or lazy ChromaDB."""
    if not session_id or not pages:
        return 0

    chunks_with_meta: list[dict[str, Any]] = []
    for page in pages:
        page_num = int(page.get("page_number", 1))
        page_text = (page.get("text") or "").strip()
        if not page_text:
            continue

        chunks = _text_splitter.split_text(page_text)
        for chunk_idx, chunk in enumerate(chunks):
            chunks_with_meta.append(
                {
                    "text": chunk,
                    "page_number": page_num,
                    "chunk_index": chunk_idx,
                }
            )

    if not chunks_with_meta:
        return 0

    return upsert_pdf_chunks(session_id, filename, chunks_with_meta)


@tool
def search_uploaded_papers(query: str, session_id: str, top_k: int = 5) -> list[dict[str, Any]]:
    """
    Search uploaded PDF research papers belonging to the active session_id.
    Returns matching passages with filename, page_number, and snippet metadata.
    """
    if not session_id or not query.strip():
        return []
    return query_pdf_chunks(session_id=session_id, query=query, top_k=top_k)


# Web & Academic Literature Search Tools

def search_tavily(query: str, max_results: int = 5) -> list[dict[str, Any]]:
    if not settings.TAVILY_API_KEY:
        return []

    url = "https://api.tavily.com/search"
    payload = {
        "api_key": settings.TAVILY_API_KEY,
        "query": query,
        "search_depth": "basic",
        "max_results": max_results,
        "include_answer": False,
    }
    try:
        http = get_shared_http_session()
        res = http.post(url, json=payload, timeout=10)
    except Exception as exc:
        logger.exception("Tavily request error")
        raise SearchProviderError("Tavily search provider failed.") from exc

    if res.status_code != 200:
        logger.warning("Tavily returned non-200 status=%s", res.status_code)
        raise SearchProviderError("Tavily search provider returned an error.")

    try:
        data = res.json()
    except Exception as exc:
        logger.exception("Tavily returned invalid JSON")
        raise SearchProviderError("Tavily search provider returned invalid data.") from exc

    return [
        {
            "title": item.get("title", "Untitled source"),
            "url": item.get("url"),
            "snippet": item.get("content", ""),
        }
        for item in data.get("results", [])
        if item.get("url")
    ]


_arxiv_client: Any = None


def _get_arxiv_client() -> Any:
    global _arxiv_client
    if _arxiv_client is None:
        import arxiv

        _arxiv_client = arxiv.Client()
    return _arxiv_client


def search_arxiv(query: str, max_results: int = 3) -> list[dict[str, Any]]:
    try:
        import arxiv

        client = _get_arxiv_client()
        search = arxiv.Search(
            query=query,
            max_results=max_results,
            sort_by=arxiv.SortCriterion.Relevance,
        )
        results = []
        for paper in client.results(search):
            results.append(
                {
                    "title": f"[arXiv] {paper.title}",
                    "url": paper.entry_id,
                    "snippet": paper.summary[:400] if paper.summary else "",
                }
            )
        return results
    except Exception as exc:
        logger.exception("arXiv search failed")
        raise SearchProviderError("arXiv search provider failed.") from exc


def search_duckduckgo(query: str, max_results: int = 4) -> list[dict[str, Any]]:
    try:
        # Support both the current ``ddgs`` package and its older package name.
        from importlib import import_module

        try:
            DDGS = import_module("ddgs").DDGS
        except ImportError:
            DDGS = import_module("duckduckgo_search").DDGS

        results = []
        with DDGS() as ddgs:
            for item in ddgs.text(query, max_results=max_results):
                results.append(
                    {
                        "title": item.get("title", "Untitled source"),
                        "url": item.get("href"),
                        "snippet": item.get("body", ""),
                    }
                )
        return results
    except Exception as exc:
        logger.exception("DuckDuckGo search failed")
        raise SearchProviderError("DuckDuckGo search provider failed.") from exc


def web_search(query: str, max_results: int = 5) -> list[dict[str, Any]]:
    results: list[dict[str, Any]] = []
    had_success = False
    provider_errors: list[Exception] = []

    # 1. Try Tavily REST API first (when configured)
    if settings.TAVILY_API_KEY:
        try:
            tavily_results = search_tavily(query, max_results=max_results)
            had_success = True
            if tavily_results:
                return tavily_results
        except SearchProviderError as exc:
            provider_errors.append(exc)

    # 2. Try arXiv academic paper search
    try:
        arxiv_results = search_arxiv(query, max_results=3)
        had_success = True
        if arxiv_results:
            results.extend(arxiv_results)
    except SearchProviderError as exc:
        provider_errors.append(exc)

    # 3. Fallback to DuckDuckGo search
    try:
        ddg_results = search_duckduckgo(query, max_results=3)
        had_success = True
        if ddg_results:
            results.extend(ddg_results)
    except SearchProviderError as exc:
        provider_errors.append(exc)

    if results:
        return results[:max_results]
    if not had_success and provider_errors:
        raise SearchProviderError("All search providers failed.") from provider_errors[0]
    return []
