from datetime import datetime, timezone
import hashlib
import logging
from pathlib import Path
import threading
from typing import Any
from urllib.parse import quote
from uuid import uuid4

import requests
from requests.adapters import HTTPAdapter

from app.core.config import settings

logger = logging.getLogger(__name__)

CHROMA_DIR = Path(__file__).resolve().parent.parent.parent / "chroma_db"
CHROMA_UPSERT_BATCH_SIZE = 32
PINECONE_EMBED_BATCH_SIZE = 32
PINECONE_UPSERT_BATCH_SIZE = 64
MAX_PINECONE_METADATA_TEXT_CHARS = 8000

_store_lock = threading.Lock()
_chroma_client: Any = None
_papers_collection: Any = None
_memory_collection: Any = None
_http_session: requests.Session | None = None
_resolved_pinecone_hosts: dict[str, str] = {}
_pinecone_sdk_client: Any = None
_pinecone_sdk_index: Any = None
_pinecone_sdk_key: tuple[str, str, str] | None = None
_pinecone_index_mode: dict[str, str] = {}  # key -> "documents" | "vectors"


class VectorStoreError(RuntimeError):
    """Raised when the configured vector store cannot complete an operation."""


def get_shared_http_session() -> requests.Session:
    """Return a shared thread-safe requests.Session with bounded connection pools."""
    global _http_session
    if _http_session is None:
        with _store_lock:
            if _http_session is None:
                sess = requests.Session()
                adapter = HTTPAdapter(pool_connections=10, pool_maxsize=20, max_retries=1)
                sess.mount("https://", adapter)
                sess.mount("http://", adapter)
                _http_session = sess
    return _http_session


def close_vector_store_resources() -> None:
    """Release pooled HTTP sessions and drop in-memory references on shutdown."""
    global _http_session, _chroma_client, _papers_collection, _memory_collection
    global _pinecone_sdk_client, _pinecone_sdk_index, _pinecone_sdk_key
    with _store_lock:
        if _http_session is not None:
            try:
                _http_session.close()
            except Exception:
                logger.debug("Ignoring error while closing shared HTTP session", exc_info=True)
            _http_session = None
        if _pinecone_sdk_index is not None:
            close_fn = getattr(_pinecone_sdk_index, "close", None)
            if callable(close_fn):
                try:
                    close_fn()
                except Exception:
                    logger.debug("Ignoring error while closing Pinecone index", exc_info=True)
        _pinecone_sdk_index = None
        _pinecone_sdk_client = None
        _pinecone_sdk_key = None
        _pinecone_index_mode.clear()
        _resolved_pinecone_hosts.clear()
        _papers_collection = None
        _memory_collection = None
        _chroma_client = None


def _get_chroma_client() -> Any:
    """Lazily initialize ChromaDB with telemetry disabled to avoid startup ONNX/memory overhead."""
    global _chroma_client
    if _chroma_client is None:
        with _store_lock:
            if _chroma_client is None:
                import chromadb
                from chromadb.config import Settings as ChromaSettings

                CHROMA_DIR.mkdir(parents=True, exist_ok=True)
                _chroma_client = chromadb.PersistentClient(
                    path=str(CHROMA_DIR),
                    settings=ChromaSettings(anonymized_telemetry=False),
                )
    return _chroma_client


def get_papers_collection() -> Any:
    """Lazily return ChromaDB collection for uploaded PDF papers."""
    global _papers_collection
    if _papers_collection is None:
        client = _get_chroma_client()
        with _store_lock:
            if _papers_collection is None:
                _papers_collection = client.get_or_create_collection(name="uploaded_papers")
    return _papers_collection


def get_memory_collection() -> Any:
    """Lazily return ChromaDB collection for stored semantic memory notes."""
    global _memory_collection
    if _memory_collection is None:
        client = _get_chroma_client()
        with _store_lock:
            if _memory_collection is None:
                _memory_collection = client.get_or_create_collection(name="research_memory")
    return _memory_collection


# ---------------------------------------------------------------------------
# Pinecone Cloud Client (Official SDK singleton + REST fallback)
# ---------------------------------------------------------------------------

def get_pinecone_client_and_index() -> tuple[Any, Any] | tuple[None, None]:
    """
    Lazily return a cached `(Pinecone, Index)` pair using the official
    `from pinecone import Pinecone` SDK when installed:
        pc = Pinecone(api_key=settings.PINECONE_API_KEY)
        index = pc.Index(settings.PINECONE_INDEX_NAME)  # or host=...
    Returns `(None, None)` if the `pinecone` package is not installed, allowing
    seamless fallback to the lightweight REST client.
    """
    global _pinecone_sdk_client, _pinecone_sdk_index, _pinecone_sdk_key

    api_key = settings.PINECONE_API_KEY.strip()
    index_name = settings.PINECONE_INDEX_NAME.strip()
    index_host = settings.PINECONE_INDEX_HOST.strip()
    if not api_key:
        raise VectorStoreError("PINECONE_API_KEY is not configured.")

    key = (api_key, index_name, index_host)
    if _pinecone_sdk_client is not None and _pinecone_sdk_index is not None and _pinecone_sdk_key == key:
        return _pinecone_sdk_client, _pinecone_sdk_index

    with _store_lock:
        if _pinecone_sdk_client is not None and _pinecone_sdk_index is not None and _pinecone_sdk_key == key:
            return _pinecone_sdk_client, _pinecone_sdk_index
        try:
            from pinecone import Pinecone
        except ImportError:
            return None, None

        try:
            pc = Pinecone(api_key=api_key)
            if index_host:
                index = pc.Index(host=index_host)
            else:
                index = pc.Index(index_name)
        except Exception as exc:
            raise VectorStoreError(f"Failed to connect to Pinecone index '{index_name}': {exc}") from exc

        _pinecone_sdk_client = pc
        _pinecone_sdk_index = index
        _pinecone_sdk_key = key
        return pc, index


def _pinecone_headers() -> dict[str, str]:
    api_key = settings.PINECONE_API_KEY.strip()
    if not api_key:
        raise VectorStoreError("PINECONE_API_KEY is not configured.")
    return {
        "Api-Key": api_key,
        "Content-Type": "application/json",
        "X-Pinecone-Api-Version": settings.PINECONE_API_VERSION,
    }


def _normalize_host(host: str) -> str:
    cleaned = host.strip().rstrip("/")
    if cleaned.startswith("https://") or cleaned.startswith("http://"):
        return cleaned
    return f"https://{cleaned}"


def get_pinecone_index_host() -> str:
    """Resolve and cache the Pinecone serverless data-plane host."""
    configured_host = settings.PINECONE_INDEX_HOST.strip()
    if configured_host:
        return _normalize_host(configured_host)

    index_name = settings.PINECONE_INDEX_NAME.strip()
    if not index_name:
        raise VectorStoreError("PINECONE_INDEX_HOST or PINECONE_INDEX_NAME must be configured.")

    cached = _resolved_pinecone_hosts.get(index_name)
    if cached:
        return cached

    http = get_shared_http_session()
    url = f"https://api.pinecone.io/indexes/{quote(index_name, safe='')}"
    try:
        res = http.get(url, headers=_pinecone_headers(), timeout=10)
    except Exception as exc:
        raise VectorStoreError("Unable to reach Pinecone control plane.") from exc

    if res.status_code != 200:
        raise VectorStoreError(
            f"Pinecone index lookup failed with status {res.status_code}."
        )

    body = res.json()
    host = (body.get("host") or "").strip()
    if not host:
        raise VectorStoreError("Pinecone index description did not include a data-plane host.")

    normalized = _normalize_host(host)
    _resolved_pinecone_hosts[index_name] = normalized
    return normalized


def pinecone_embed_texts(
    texts: list[str],
    input_type: str = "passage",
) -> list[list[float]]:
    """Generate embeddings via Pinecone Inference (SDK when installed, else REST API)."""
    if not texts:
        return []

    model = settings.PINECONE_EMBED_MODEL.strip() or "multilingual-e5-large"
    pc, _ = get_pinecone_client_and_index()
    if pc is not None and hasattr(pc, "inference"):
        vectors: list[list[float]] = []
        for start in range(0, len(texts), PINECONE_EMBED_BATCH_SIZE):
            batch = texts[start : start + PINECONE_EMBED_BATCH_SIZE]
            try:
                response = pc.inference.embed(
                    model=model,
                    inputs=batch,
                    parameters={"input_type": input_type, "truncate": "END"},
                )
            except Exception as exc:
                raise VectorStoreError("Pinecone SDK embedding request failed.") from exc

            items = list(response.data) if hasattr(response, "data") else list(response)
            if len(items) != len(batch):
                raise VectorStoreError("Pinecone embedding count mismatch.")
            for item in items:
                values = item["values"] if isinstance(item, dict) else getattr(item, "values", None)
                if not isinstance(values, list) or not values:
                    raise VectorStoreError("Pinecone embedding payload missing vector values.")
                vectors.append(values)
        return vectors

    http = get_shared_http_session()
    headers = _pinecone_headers()
    vectors = []

    for start in range(0, len(texts), PINECONE_EMBED_BATCH_SIZE):
        batch = texts[start : start + PINECONE_EMBED_BATCH_SIZE]
        payload = {
            "model": model,
            "parameters": {
                "input_type": input_type,
                "truncate": "END",
            },
            "inputs": [{"text": text} for text in batch],
        }
        try:
            res = http.post(
                "https://api.pinecone.io/embed",
                headers=headers,
                json=payload,
                timeout=20,
            )
        except Exception as exc:
            raise VectorStoreError("Pinecone embedding request failed.") from exc

        if res.status_code != 200:
            raise VectorStoreError(
                f"Pinecone embedding API returned status {res.status_code}."
            )

        data = res.json().get("data") or []
        if len(data) != len(batch):
            raise VectorStoreError("Pinecone embedding count mismatch.")
        for item in data:
            values = item.get("values")
            if not isinstance(values, list) or not values:
                raise VectorStoreError("Pinecone embedding payload missing vector values.")
            vectors.append(values)

    return vectors


def _is_document_schema_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "document schema" in msg or "documents api" in msg


def _index_mode_cache_key() -> str:
    return (
        settings.PINECONE_INDEX_HOST.strip()
        or settings.PINECONE_INDEX_NAME.strip()
        or "default"
    )


def _use_pinecone_documents_api(index: Any) -> bool:
    """Return True if the index is known (or discovered) to use Pinecone's Documents API."""
    if index is None or not hasattr(index, "documents"):
        return False
    mode = _pinecone_index_mode.get(_index_mode_cache_key())
    if mode is not None:
        return mode == "documents"
    # Probe index description once if control plane is reachable
    index_name = settings.PINECONE_INDEX_NAME.strip()
    if index_name and settings.PINECONE_API_KEY.strip():
        try:
            http = get_shared_http_session()
            res = http.get(
                f"https://api.pinecone.io/indexes/{quote(index_name, safe='')}",
                headers={
                    "Api-Key": settings.PINECONE_API_KEY.strip(),
                    "X-Pinecone-Api-Version": "2026-07",
                },
                timeout=8,
            )
            if res.status_code == 200:
                body = res.json()
                detected = "documents" if body.get("schema") else "vectors"
                _pinecone_index_mode[_index_mode_cache_key()] = detected
                return detected == "documents"
        except Exception:
            pass
    return False


def _pinecone_upsert(
    records: list[dict[str, Any]],
    namespace: str | None = None,
) -> int:
    """Embed and upsert records into Pinecone (auto-supports Documents API & Vectors API)."""
    if not records:
        return 0

    ns = (namespace if namespace is not None else settings.PINECONE_NAMESPACE).strip() or "__default__"
    _, index = get_pinecone_client_and_index()

    def _upsert_via_documents(target_index: Any) -> int:
        total_docs = 0
        for start in range(0, len(records), PINECONE_UPSERT_BATCH_SIZE):
            batch_records = records[start : start + PINECONE_UPSERT_BATCH_SIZE]
            docs = []
            for rec in batch_records:
                meta = dict(rec.get("metadata") or {})
                doc: dict[str, Any] = {
                    "_id": str(rec["id"]),
                    "chunk_text": str(rec["text"])[:MAX_PINECONE_METADATA_TEXT_CHARS],
                    "title": str(meta.get("title") or meta.get("filename") or "Research Chunk"),
                }
                for k, v in meta.items():
                    if k not in ("_id", "chunk_text", "title") and v is not None:
                        doc[k] = v
                docs.append(doc)
            try:
                target_index.documents.upsert(namespace=ns, documents=docs)
            except Exception as exc:
                raise VectorStoreError("Pinecone Documents API upsert failed.") from exc
            total_docs += len(docs)
        return total_docs

    if index is not None and _use_pinecone_documents_api(index):
        return _upsert_via_documents(index)

    texts = [str(rec["text"]) for rec in records]
    embeddings = pinecone_embed_texts(texts, input_type="passage")

    if index is not None:
        total = 0
        for start in range(0, len(records), PINECONE_UPSERT_BATCH_SIZE):
            batch_records = records[start : start + PINECONE_UPSERT_BATCH_SIZE]
            batch_embeddings = embeddings[start : start + PINECONE_UPSERT_BATCH_SIZE]
            vectors = []
            for rec, values in zip(batch_records, batch_embeddings):
                meta = dict(rec.get("metadata") or {})
                meta["text"] = str(rec["text"])[:MAX_PINECONE_METADATA_TEXT_CHARS]
                vectors.append(
                    {
                        "id": str(rec["id"]),
                        "values": values,
                        "metadata": meta,
                    }
                )
            try:
                upsert_kwargs: dict[str, Any] = {"vectors": vectors}
                if ns and ns != "__default__":
                    upsert_kwargs["namespace"] = ns
                index.upsert(**upsert_kwargs)
            except Exception as exc:
                if _is_document_schema_error(exc) and hasattr(index, "documents"):
                    _pinecone_index_mode[_index_mode_cache_key()] = "documents"
                    return _upsert_via_documents(index)
                raise VectorStoreError("Pinecone SDK vector upsert failed.") from exc
            total += len(vectors)
        return total

    host = get_pinecone_index_host()
    http = get_shared_http_session()
    headers = _pinecone_headers()

    total = 0
    for start in range(0, len(records), PINECONE_UPSERT_BATCH_SIZE):
        batch_records = records[start : start + PINECONE_UPSERT_BATCH_SIZE]
        batch_embeddings = embeddings[start : start + PINECONE_UPSERT_BATCH_SIZE]
        vectors = []
        for rec, values in zip(batch_records, batch_embeddings):
            meta = dict(rec.get("metadata") or {})
            meta["text"] = str(rec["text"])[:MAX_PINECONE_METADATA_TEXT_CHARS]
            vectors.append(
                {
                    "id": str(rec["id"]),
                    "values": values,
                    "metadata": meta,
                }
            )
        payload: dict[str, Any] = {"vectors": vectors}
        if ns and ns != "__default__":
            payload["namespace"] = ns

        try:
            res = http.post(
                f"{host}/vectors/upsert",
                headers=headers,
                json=payload,
                timeout=20,
            )
        except Exception as exc:
            raise VectorStoreError("Pinecone vector upsert failed.") from exc

        if res.status_code != 200:
            raise VectorStoreError(f"Pinecone upsert returned status {res.status_code}.")
        total += len(vectors)

    return total


def _extract_document_match(item: Any) -> dict[str, Any]:
    """Normalize a Pinecone Documents API search match into `{id, score, metadata}`."""
    if isinstance(item, dict):
        doc_id = str(item.get("_id") or item.get("id") or "")
        score = item.get("score") or item.get("_score")
        fields = item.get("fields") if isinstance(item.get("fields"), dict) else item
        meta = {k: v for k, v in fields.items() if k not in ("_id", "id", "score", "_score")}
    else:
        raw = item.to_dict() if hasattr(item, "to_dict") else vars(item)
        doc_id = str(getattr(item, "_id", None) or getattr(item, "id", None) or raw.get("_id") or "")
        score = getattr(item, "score", None)
        if score is None:
            score = getattr(item, "_score", raw.get("score"))
        fields = getattr(item, "fields", None)
        if isinstance(fields, dict):
            meta = dict(fields)
        elif hasattr(fields, "to_dict"):
            meta = fields.to_dict()
        else:
            meta = {k: v for k, v in raw.items() if k not in ("_id", "id", "score", "_score")}

    if "chunk_text" in meta and "text" not in meta:
        meta["text"] = meta["chunk_text"]
    return {"id": doc_id, "score": score, "metadata": meta}


def _pinecone_query(
    query_text: str,
    top_k: int,
    metadata_filter: dict[str, Any] | None = None,
    namespace: str | None = None,
) -> list[dict[str, Any]]:
    """Search Pinecone using Documents API (integrated semantic search) or Vectors API."""
    cleaned = query_text.strip()
    if not cleaned:
        return []

    ns = (namespace if namespace is not None else settings.PINECONE_NAMESPACE).strip() or "__default__"
    clamped_k = max(1, min(top_k, 50))
    _, index = get_pinecone_client_and_index()

    def _search_via_documents(target_index: Any) -> list[dict[str, Any]]:
        search_kwargs: dict[str, Any] = {
            "namespace": ns,
            "top_k": clamped_k,
            "score_by": [
                {
                    "type": "embed",
                    "field": "chunk_text",
                    "query": cleaned,
                }
            ],
            "include_fields": [
                "title",
                "chunk_text",
                "filename",
                "page_number",
                "chunk_index",
                "session_id",
                "record_type",
                "user_id",
                "source_url",
                "tags_csv",
                "created_at",
            ],
        }
        if metadata_filter:
            search_kwargs["filter"] = metadata_filter
        try:
            res = target_index.documents.search(**search_kwargs)
        except Exception as exc:
            # Some namespaces return 404 before any document has been upserted
            if "404" in str(exc) or "not found" in str(exc).lower():
                return []
            raise VectorStoreError("Pinecone Documents API search failed.") from exc

        raw_matches = res.get("matches") if isinstance(res, dict) else getattr(res, "matches", [])
        return [_extract_document_match(m) for m in (raw_matches or [])]

    if index is not None and _use_pinecone_documents_api(index):
        return _search_via_documents(index)

    query_vec = pinecone_embed_texts([cleaned], input_type="query")[0]

    if index is not None:
        query_kwargs: dict[str, Any] = {
            "vector": query_vec,
            "top_k": clamped_k,
            "include_metadata": True,
        }
        if ns and ns != "__default__":
            query_kwargs["namespace"] = ns
        if metadata_filter:
            query_kwargs["filter"] = metadata_filter
        try:
            res = index.query(**query_kwargs)
        except Exception as exc:
            if _is_document_schema_error(exc) and hasattr(index, "documents"):
                _pinecone_index_mode[_index_mode_cache_key()] = "documents"
                return _search_via_documents(index)
            raise VectorStoreError("Pinecone SDK vector query failed.") from exc

        raw_matches = res.get("matches") if isinstance(res, dict) else getattr(res, "matches", [])
        normalized: list[dict[str, Any]] = []
        for m in raw_matches or []:
            if isinstance(m, dict):
                normalized.append(m)
            else:
                normalized.append(
                    {
                        "id": getattr(m, "id", ""),
                        "score": getattr(m, "score", None),
                        "metadata": dict(getattr(m, "metadata", None) or {}),
                    }
                )
        return normalized

    host = get_pinecone_index_host()
    http = get_shared_http_session()
    headers = _pinecone_headers()

    payload: dict[str, Any] = {
        "vector": query_vec,
        "top_k": clamped_k,
        "include_metadata": True,
    }
    if ns and ns != "__default__":
        payload["namespace"] = ns
    if metadata_filter:
        payload["filter"] = metadata_filter

    try:
        res = http.post(
            f"{host}/query",
            headers=headers,
            json=payload,
            timeout=15,
        )
    except Exception as exc:
        raise VectorStoreError("Pinecone vector query failed.") from exc

    if res.status_code != 200:
        raise VectorStoreError(f"Pinecone query returned status {res.status_code}.")

    return res.json().get("matches") or []


def _pinecone_list_ids(
    prefix: str,
    limit: int = 100,
    namespace: str | None = None,
) -> list[str]:
    """List vector/document IDs matching a prefix on Pinecone Serverless indexes."""
    ns = (namespace if namespace is not None else settings.PINECONE_NAMESPACE).strip() or "__default__"
    _, index = get_pinecone_client_and_index()

    def _list_via_documents(target_index: Any) -> list[str]:
        collected_docs: list[str] = []
        try:
            for item in target_index.documents.list(
                namespace=ns,
                prefix=prefix,
                limit=min(100, max(1, limit)),
            ):
                doc_id = (
                    item.get("_id") or item.get("id")
                    if isinstance(item, dict)
                    else getattr(item, "_id", None) or getattr(item, "id", None)
                )
                if doc_id:
                    collected_docs.append(str(doc_id))
                    if len(collected_docs) >= limit:
                        return collected_docs
            return collected_docs
        except Exception as exc:
            if "404" in str(exc) or "not found" in str(exc).lower():
                return []
            raise VectorStoreError("Pinecone Documents API list failed.") from exc

    if index is not None and _use_pinecone_documents_api(index):
        return _list_via_documents(index)

    if index is not None and hasattr(index, "list"):
        collected_sdk: list[str] = []
        try:
            list_kwargs: dict[str, Any] = {"prefix": prefix, "limit": min(100, max(1, limit))}
            if ns and ns != "__default__":
                list_kwargs["namespace"] = ns
            for page in index.list(**list_kwargs):
                for vec_id in page:
                    collected_sdk.append(str(vec_id))
                    if len(collected_sdk) >= limit:
                        return collected_sdk
            return collected_sdk
        except Exception as exc:
            if _is_document_schema_error(exc) and hasattr(index, "documents"):
                _pinecone_index_mode[_index_mode_cache_key()] = "documents"
                return _list_via_documents(index)
            raise VectorStoreError("Pinecone SDK list vectors request failed.") from exc

    host = get_pinecone_index_host()
    http = get_shared_http_session()
    headers = _pinecone_headers()

    collected: list[str] = []
    pagination_token: str | None = None
    while True:
        page_limit = min(100, max(1, limit - len(collected)))
        params: dict[str, Any] = {"prefix": prefix, "limit": page_limit}
        if ns and ns != "__default__":
            params["namespace"] = ns
        if pagination_token:
            params["paginationToken"] = pagination_token

        try:
            res = http.get(
                f"{host}/vectors/list",
                headers=headers,
                params=params,
                timeout=15,
            )
        except Exception as exc:
            raise VectorStoreError("Pinecone list vectors request failed.") from exc

        if res.status_code != 200:
            raise VectorStoreError(f"Pinecone list vectors returned status {res.status_code}.")

        body = res.json()
        for item in body.get("vectors") or []:
            vec_id = item.get("id")
            if vec_id:
                collected.append(str(vec_id))
                if len(collected) >= limit:
                    return collected

        pagination_token = (body.get("pagination") or {}).get("next")
        if not pagination_token:
            break

    return collected


def _pinecone_delete(
    ids: list[str] | None = None,
    metadata_filter: dict[str, Any] | None = None,
    prefix: str | None = None,
    namespace: str | None = None,
) -> None:
    """Delete records from Pinecone (auto-supports Documents API & Vectors API)."""
    ns = (namespace if namespace is not None else settings.PINECONE_NAMESPACE).strip() or "__default__"
    target_ids = list(ids or [])
    if prefix and not target_ids:
        try:
            target_ids = _pinecone_list_ids(prefix=prefix, limit=1000, namespace=ns)
        except VectorStoreError:
            target_ids = []

    _, index = get_pinecone_client_and_index()

    def _delete_via_documents(target_index: Any) -> None:
        try:
            if target_ids:
                for start in range(0, len(target_ids), 500):
                    target_index.documents.delete(
                        namespace=ns,
                        ids=target_ids[start : start + 500],
                    )
                return
            if metadata_filter:
                target_index.documents.delete(namespace=ns, filter=metadata_filter)
        except Exception as exc:
            if "404" in str(exc) or "not found" in str(exc).lower():
                return
            raise VectorStoreError("Pinecone Documents API delete failed.") from exc

    if index is not None and _use_pinecone_documents_api(index):
        _delete_via_documents(index)
        return

    if index is not None:
        if target_ids:
            for start in range(0, len(target_ids), 500):
                del_kwargs: dict[str, Any] = {"ids": target_ids[start : start + 500]}
                if ns and ns != "__default__":
                    del_kwargs["namespace"] = ns
                try:
                    index.delete(**del_kwargs)
                except Exception as exc:
                    if _is_document_schema_error(exc) and hasattr(index, "documents"):
                        _pinecone_index_mode[_index_mode_cache_key()] = "documents"
                        _delete_via_documents(index)
                        return
                    raise VectorStoreError("Pinecone SDK delete by IDs failed.") from exc
            return
        if metadata_filter:
            del_kwargs = {"filter": metadata_filter}
            if ns and ns != "__default__":
                del_kwargs["namespace"] = ns
            try:
                index.delete(**del_kwargs)
            except Exception as exc:
                if _is_document_schema_error(exc) and hasattr(index, "documents"):
                    _pinecone_index_mode[_index_mode_cache_key()] = "documents"
                    _delete_via_documents(index)
                    return
                raise VectorStoreError("Pinecone SDK filter delete failed.") from exc
        return

    host = get_pinecone_index_host()
    http = get_shared_http_session()
    headers = _pinecone_headers()

    if target_ids:
        for start in range(0, len(target_ids), 500):
            payload: dict[str, Any] = {"ids": target_ids[start : start + 500]}
            if ns and ns != "__default__":
                payload["namespace"] = ns
            res = http.post(f"{host}/vectors/delete", headers=headers, json=payload, timeout=15)
            if res.status_code != 200:
                raise VectorStoreError(f"Pinecone delete by IDs returned status {res.status_code}.")
        return

    if metadata_filter:
        payload = {"filter": metadata_filter}
        if ns and ns != "__default__":
            payload["namespace"] = ns
        res = http.post(f"{host}/vectors/delete", headers=headers, json=payload, timeout=15)
        if res.status_code not in (200, 404):
            raise VectorStoreError(f"Pinecone filter delete returned status {res.status_code}.")


# ---------------------------------------------------------------------------
# Unified PDF Document Vector Operations (Pinecone or Lazy ChromaDB)
# ---------------------------------------------------------------------------

def _safe_file_hash(filename: str) -> str:
    return hashlib.sha256(filename.encode("utf-8")).hexdigest()[:12]


def _pdf_prefix(session_id: str, filename: str | None = None) -> str:
    if filename is None:
        return f"pdf:{session_id}:"
    return f"pdf:{session_id}:{_safe_file_hash(filename)}:"


def upsert_pdf_chunks(
    session_id: str,
    filename: str,
    chunks_with_meta: list[dict[str, Any]],
) -> int:
    """Upsert chunked PDF pages into the active vector backend in bounded batches."""
    if not session_id or not chunks_with_meta:
        return 0

    delete_pdf_chunks(session_id, filename=filename)

    if settings.active_vector_backend == "pinecone":
        file_prefix = _pdf_prefix(session_id, filename)
        records = [
            {
                "id": f"{file_prefix}p{item['page_number']}:c{item['chunk_index']}",
                "text": item["text"],
                "metadata": {
                    "record_type": "pdf",
                    "session_id": session_id,
                    "filename": filename,
                    "page_number": int(item["page_number"]),
                    "chunk_index": int(item["chunk_index"]),
                },
            }
            for item in chunks_with_meta
        ]
        return _pinecone_upsert(records)

    collection = get_papers_collection()
    total = 0
    for start in range(0, len(chunks_with_meta), CHROMA_UPSERT_BATCH_SIZE):
        batch = chunks_with_meta[start : start + CHROMA_UPSERT_BATCH_SIZE]
        collection.upsert(
            ids=[
                f"{session_id}:{filename}:p{item['page_number']}:c{item['chunk_index']}"
                for item in batch
            ],
            documents=[str(item["text"]) for item in batch],
            metadatas=[
                {
                    "session_id": session_id,
                    "filename": filename,
                    "page_number": int(item["page_number"]),
                    "chunk_index": int(item["chunk_index"]),
                }
                for item in batch
            ],
        )
        total += len(batch)
    return total


def query_pdf_chunks(session_id: str, query: str, top_k: int = 5) -> list[dict[str, Any]]:
    """Query indexed PDF chunks for one session from Pinecone or ChromaDB."""
    if not session_id or not query.strip():
        return []

    if settings.active_vector_backend == "pinecone":
        matches = _pinecone_query(
            query_text=query,
            top_k=top_k,
            metadata_filter={
                "record_type": {"$eq": "pdf"},
                "session_id": {"$eq": session_id},
            },
        )
        output: list[dict[str, Any]] = []
        for match in matches:
            meta = match.get("metadata") or {}
            filename = meta.get("filename", "uploaded.pdf")
            page_num = int(meta.get("page_number", 1))
            raw_score = match.get("score")
            output.append(
                {
                    "title": f"{filename} (Page {page_num})",
                    "url": f"pdf://{filename}#page={page_num}",
                    "snippet": str(meta.get("text") or ""),
                    "score": round(float(raw_score), 4) if raw_score is not None else None,
                }
            )
        return output

    collection = get_papers_collection()
    collection_size = collection.count()
    if collection_size == 0:
        return []

    result_count = min(max(top_k, 1), collection_size)
    results = collection.query(
        query_texts=[query.strip()],
        n_results=result_count,
        where={"session_id": session_id},
    )

    docs = (results.get("documents") or [[]])[0]
    metas = (results.get("metadatas") or [[]])[0]
    distances = (results.get("distances") or [[]])[0]

    matches_out: list[dict[str, Any]] = []
    for idx, text in enumerate(docs):
        meta = metas[idx] if idx < len(metas) else {}
        filename = meta.get("filename", "uploaded.pdf")
        page_num = meta.get("page_number", 1)
        score = round(1.0 - float(distances[idx]), 4) if idx < len(distances) else None
        matches_out.append(
            {
                "title": f"{filename} (Page {page_num})",
                "url": f"pdf://{filename}#page={page_num}",
                "snippet": text,
                "score": score,
            }
        )
    return matches_out


def has_session_pdf_chunks(session_id: str) -> bool:
    """Return whether a session has any indexed PDF chunks in the active store."""
    if not session_id:
        return False

    if settings.active_vector_backend == "pinecone":
        ids = _pinecone_list_ids(prefix=_pdf_prefix(session_id), limit=1)
        return bool(ids)

    # Avoid loading ChromaDB/ONNX on disk if no Chroma SQLite DB exists yet
    if _chroma_client is None and not (CHROMA_DIR / "chroma.sqlite3").exists():
        return False

    collection = get_papers_collection()
    result = collection.get(
        where={"session_id": session_id},
        limit=1,
        include=["metadatas"],
    )
    return bool(result.get("ids"))


def delete_pdf_chunks(session_id: str, filename: str | None = None) -> None:
    """Delete PDF chunks for an entire session or a specific file within a session."""
    if not session_id:
        return

    if settings.active_vector_backend == "pinecone":
        prefix = _pdf_prefix(session_id, filename)
        meta_filter: dict[str, Any] = {
            "record_type": {"$eq": "pdf"},
            "session_id": {"$eq": session_id},
        }
        if filename is not None:
            meta_filter["filename"] = {"$eq": filename}
        _pinecone_delete(prefix=prefix, metadata_filter=meta_filter)
        return

    if _chroma_client is None and not (CHROMA_DIR / "chroma.sqlite3").exists():
        return

    collection = get_papers_collection()
    if filename is not None:
        collection.delete(
            where={"$and": [{"session_id": session_id}, {"filename": filename}]}
        )
    else:
        collection.delete(where={"session_id": session_id})


# ---------------------------------------------------------------------------
# User Semantic Memory Store Operations (Pinecone-first with Chroma fallback)
# ---------------------------------------------------------------------------

def store_user_memory(
    user_id: int,
    content: str,
    title: str | None = None,
    session_id: str | None = None,
    tags: list[str] | None = None,
    source_url: str | None = None,
) -> dict[str, Any]:
    """Store a semantic research memory entry scoped to the authenticated user."""
    cleaned_content = content.strip()
    if not cleaned_content:
        raise ValueError("Memory content cannot be empty.")

    short_id = uuid4().hex[:16]
    memory_id = f"mem:u{user_id}:{short_id}"
    created_at = datetime.now(timezone.utc).isoformat()
    clean_tags = [t.strip() for t in (tags or []) if t and t.strip()][:15]
    clean_title = (title or "").strip() or (
        cleaned_content[:77] + "..." if len(cleaned_content) > 80 else cleaned_content
    )
    clean_session = (session_id or "").strip()
    clean_url = (source_url or "").strip()

    backend = settings.active_vector_backend
    metadata: dict[str, Any] = {
        "record_type": "memory",
        "user_id": int(user_id),
        "title": clean_title,
        "session_id": clean_session,
        "source_url": clean_url,
        "tags_csv": ",".join(clean_tags),
        "created_at": created_at,
    }

    if backend == "pinecone":
        _pinecone_upsert(
            [
                {
                    "id": memory_id,
                    "text": cleaned_content,
                    "metadata": metadata,
                }
            ]
        )
    else:
        collection = get_memory_collection()
        collection.upsert(
            ids=[memory_id],
            documents=[cleaned_content],
            metadatas=[metadata],
        )

    return {
        "memory_id": memory_id,
        "title": clean_title,
        "content": cleaned_content,
        "session_id": clean_session or None,
        "source_url": clean_url or None,
        "tags": clean_tags,
        "backend": backend,
        "created_at": created_at,
    }


def search_user_memories(
    user_id: int,
    query: str,
    top_k: int = 5,
    session_id: str | None = None,
) -> list[dict[str, Any]]:
    """Retrieve semantic research memories belonging to the authenticated user."""
    cleaned_query = query.strip()
    if not cleaned_query:
        return []

    clean_session = (session_id or "").strip()
    backend = settings.active_vector_backend

    if backend == "pinecone":
        meta_filter: dict[str, Any] = {
            "record_type": {"$eq": "memory"},
            "user_id": {"$eq": int(user_id)},
        }
        if clean_session:
            meta_filter["session_id"] = {"$eq": clean_session}

        matches = _pinecone_query(
            query_text=cleaned_query,
            top_k=top_k,
            metadata_filter=meta_filter,
        )
        items: list[dict[str, Any]] = []
        for match in matches:
            meta = match.get("metadata") or {}
            tags_csv = str(meta.get("tags_csv") or "")
            raw_score = match.get("score")
            items.append(
                {
                    "memory_id": str(match.get("id") or ""),
                    "title": str(meta.get("title") or "Research Memory"),
                    "content": str(meta.get("text") or ""),
                    "session_id": str(meta.get("session_id") or "") or None,
                    "source_url": str(meta.get("source_url") or "") or None,
                    "tags": [t for t in tags_csv.split(",") if t],
                    "score": round(float(raw_score), 4) if raw_score is not None else None,
                    "backend": "pinecone",
                    "created_at": str(meta.get("created_at") or "") or None,
                }
            )
        return items

    if _chroma_client is None and not (CHROMA_DIR / "chroma.sqlite3").exists():
        return []

    collection = get_memory_collection()
    collection_size = collection.count()
    if collection_size == 0:
        return []

    where_clause: dict[str, Any]
    if clean_session:
        where_clause = {
            "$and": [
                {"user_id": int(user_id)},
                {"session_id": clean_session},
            ]
        }
    else:
        where_clause = {"user_id": int(user_id)}

    results = collection.query(
        query_texts=[cleaned_query],
        n_results=min(max(top_k, 1), collection_size),
        where=where_clause,
    )

    ids = (results.get("ids") or [[]])[0]
    docs = (results.get("documents") or [[]])[0]
    metas = (results.get("metadatas") or [[]])[0]
    distances = (results.get("distances") or [[]])[0]

    chroma_items: list[dict[str, Any]] = []
    for idx, doc in enumerate(docs):
        meta = metas[idx] if idx < len(metas) else {}
        mem_id = ids[idx] if idx < len(ids) else ""
        tags_csv = str(meta.get("tags_csv") or "")
        score = round(1.0 - float(distances[idx]), 4) if idx < len(distances) else None
        chroma_items.append(
            {
                "memory_id": str(mem_id),
                "title": str(meta.get("title") or "Research Memory"),
                "content": str(doc or ""),
                "session_id": str(meta.get("session_id") or "") or None,
                "source_url": str(meta.get("source_url") or "") or None,
                "tags": [t for t in tags_csv.split(",") if t],
                "score": score,
                "backend": "chroma",
                "created_at": str(meta.get("created_at") or "") or None,
            }
        )
    return chroma_items


def delete_user_memory(user_id: int, memory_id: str) -> bool:
    """Delete a user's stored semantic memory entry, enforcing ownership by ID prefix."""
    cleaned_id = memory_id.strip()
    expected_prefix = f"mem:u{int(user_id)}:"
    if not cleaned_id.startswith(expected_prefix):
        return False

    if settings.active_vector_backend == "pinecone":
        _pinecone_delete(ids=[cleaned_id])
        return True

    if _chroma_client is None and not (CHROMA_DIR / "chroma.sqlite3").exists():
        return False

    collection = get_memory_collection()
    existing = collection.get(ids=[cleaned_id], include=["metadatas"])
    found_ids = existing.get("ids") or []
    if not found_ids:
        return False
    collection.delete(ids=[cleaned_id])
    return True
