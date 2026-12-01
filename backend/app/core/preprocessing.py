import hashlib
import re


def normalize_query(query: str) -> str:
    """
    Standardize search query:
    - Lowercase
    - Strip excessive whitespace
    - Remove conversational noise words ("can you tell me", "please find", etc.)
    """
    cleaned = query.strip().lower()
    noise_patterns = [
        r"^(please\s+)?(tell\s+me\s+about|what\s+is|what\s+are|explain|find\s+papers\s+on|find\s+research\s+on)\s+",
        r"^(can\s+you\s+)?(explain|summarize|give\s+me\s+details\s+on)\s+",
    ]
    for pattern in noise_patterns:
        cleaned = re.sub(pattern, "", cleaned).strip()

    cleaned = re.sub(r"[^\w\s\-]", "", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip() or query.strip()


def extract_keywords(query: str) -> list[str]:
    """Extract primary academic search entities and terms for prefetching."""
    tokens = normalize_query(query).split()
    stopwords = {
        "a", "an", "the", "and", "or", "in", "of", "on", "for", "with", "to", "by", "is", "are",
        "was", "were", "using", "based", "from", "at", "about", "how", "why",
    }
    keywords = [token for token in tokens if token not in stopwords and len(token) > 2]
    return keywords or tokens


def get_preprocessed_cache_key(
    query: str,
    session_id: str | None = None,
    reasoning_mode: str | None = None,
) -> str:
    """Generate a normalized Redis key, scoped by session and reasoning mode."""
    norm = normalize_query(query)
    if session_id:
        norm = f"{norm}\0session:{session_id}"
    if reasoning_mode:
        norm = f"{norm}\0mode:{reasoning_mode}"
    return f"research:{hashlib.sha256(norm.encode()).hexdigest()}"