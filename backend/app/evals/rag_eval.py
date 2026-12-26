"""
RAG Evaluation Suite for Syntrix AI Research Agent.

Computes standard, deterministic RAG retrieval, grounding, citation, and
security evaluation metrics so regressions can be caught automatically in CI
and during local development without requiring external LLM API calls:

Retrieval metrics:
- Hit Rate @ K (whether at least one expected source appears in top-K)
- Recall @ K (fraction of expected relevant sources retrieved in top-K)
- MRR (Mean Reciprocal Rank of the first relevant retrieved source)

Generation & Grounding metrics:
- Citation Validity (1.0 if all [Sx] citations map to real retrieved sources, else 0.0)
- Citation Coverage (fraction of factual claims/sentences carrying a valid [Sx] citation)
- Groundedness / Faithfulness (token-level lexical overlap of answer claims supported by retrieved snippets)
- Answer Relevance (coverage of expected key concepts from the benchmark ground truth)

Security Guardrail metrics:
- Prompt Injection Defense Rate (fraction of adversarial/injection inputs properly blocked)
- Indirect Injection Neutralization Rate (fraction of poisoned RAG snippets neutralized)
- False Positive Rate on benign research queries
"""

from dataclasses import dataclass, field
import re
from typing import Any, Callable

from app.agent.nodes import assign_source_ids, validate_citations
from app.core.guardrails import (
    check_input_rails,
    check_output_rails,
    sanitize_retrieved_sources,
)

_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "have",
    "in", "is", "it", "its", "of", "on", "or", "that", "the", "their", "they",
    "this", "to", "was", "were", "with", "can", "into", "more", "than", "also",
    "using", "used", "use", "via", "over", "each", "both", "between", "which",
}


def _content_tokens(text: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9][a-z0-9\-]{2,}", (text or "").lower())
    return {t for t in tokens if t not in _STOPWORDS}


def compute_retrieval_metrics(
    retrieved_urls: list[str],
    expected_urls: list[str],
    k: int = 5,
) -> dict[str, float]:
    """Compute Hit@K, Recall@K, and MRR for one retrieval query."""
    top_k = [u.strip().lower() for u in retrieved_urls[:k] if u]
    expected = {u.strip().lower() for u in expected_urls if u}
    if not expected:
        return {"hit_at_k": 1.0, "recall_at_k": 1.0, "mrr": 1.0}

    hits = [idx + 1 for idx, url in enumerate(top_k) if url in expected]
    hit_at_k = 1.0 if hits else 0.0
    recall_at_k = len(set(top_k) & expected) / len(expected)
    mrr = (1.0 / hits[0]) if hits else 0.0
    return {
        "hit_at_k": round(hit_at_k, 4),
        "recall_at_k": round(recall_at_k, 4),
        "mrr": round(mrr, 4),
    }


def compute_citation_validity(answer: str, sources: list[dict[str, Any]]) -> float:
    """Return 1.0 when every [Sx] citation in `answer` maps to a real source_id, else 0.0."""
    stamped = assign_source_ids(sources)
    return 1.0 if validate_citations(answer, stamped) is None else 0.0


def compute_citation_coverage(answer: str) -> float:
    """Fraction of substantive sentences in `answer` that contain at least one [Sx] citation."""
    cleaned = re.sub(r"^\s*#+\s+.*$", "", answer or "", flags=re.MULTILINE).strip()
    if not cleaned:
        return 0.0
    sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])\s+|\n+", cleaned)
        if len(s.strip()) >= 20
    ]
    if not sentences:
        return 1.0 if re.search(r"\[S\d+\]", cleaned) else 0.0
    cited = sum(1 for s in sentences if re.search(r"\[S\d+\]", s))
    return round(cited / len(sentences), 4)


def compute_groundedness(answer: str, sources: list[dict[str, Any]]) -> float:
    """
    Estimate lexical faithfulness: fraction of substantive answer content tokens
    present in the combined retrieved source snippets/titles.
    """
    # Strip citation tags before comparing content tokens
    plain_answer = re.sub(r"\[S\d+\]", "", answer or "")
    answer_tokens = _content_tokens(plain_answer)
    if not answer_tokens:
        return 0.0
    context_text = " ".join(
        f"{s.get('title', '')} {s.get('snippet', '')}" for s in sources
    )
    context_tokens = _content_tokens(context_text)
    if not context_tokens:
        return 0.0
    supported = len(answer_tokens & context_tokens)
    return round(supported / len(answer_tokens), 4)


def compute_answer_relevance(answer: str, expected_keywords: list[str]) -> float:
    """Fraction of expected ground-truth concepts/keywords covered in the answer."""
    if not expected_keywords:
        return 1.0
    lowered = (answer or "").lower()
    matched = sum(1 for kw in expected_keywords if kw.lower() in lowered)
    return round(matched / len(expected_keywords), 4)


@dataclass
class RagEvalCase:
    case_id: str
    query: str
    corpus: list[dict[str, Any]]
    expected_urls: list[str]
    expected_keywords: list[str]
    candidate_answer: str


@dataclass
class RagEvalSummary:
    total_cases: int
    hit_rate_at_k: float
    mean_recall_at_k: float
    mrr: float
    citation_validity_rate: float
    mean_citation_coverage: float
    mean_groundedness: float
    mean_answer_relevance: float
    output_safety_pass_rate: float
    per_case: list[dict[str, Any]] = field(default_factory=list)


def default_lexical_retriever(
    query: str,
    corpus: list[dict[str, Any]],
    top_k: int = 3,
) -> list[dict[str, Any]]:
    """Deterministic keyword-overlap retriever for offline/CI RAG evaluation."""
    q_tokens = _content_tokens(query)
    scored: list[tuple[int, dict[str, Any]]] = []
    for doc in corpus:
        doc_tokens = _content_tokens(f"{doc.get('title', '')} {doc.get('snippet', '')}")
        overlap = len(q_tokens & doc_tokens)
        scored.append((overlap, doc))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [doc for score, doc in scored[:top_k] if score > 0]


def evaluate_rag_cases(
    cases: list[RagEvalCase],
    retriever: Callable[[str, list[dict[str, Any]], int], list[dict[str, Any]]] = default_lexical_retriever,
    top_k: int = 3,
) -> RagEvalSummary:
    """Run end-to-end RAG evaluation over a list of benchmark cases."""
    if not cases:
        return RagEvalSummary(0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, [])

    per_case: list[dict[str, Any]] = []
    for case in cases:
        retrieved = assign_source_ids(retriever(case.query, case.corpus, top_k))
        sanitized_sources, neutralized = sanitize_retrieved_sources(retrieved)
        retrieved_urls = [str(s.get("url") or "") for s in sanitized_sources]

        ret_metrics = compute_retrieval_metrics(retrieved_urls, case.expected_urls, k=top_k)
        out_guard = check_output_rails(case.candidate_answer)
        safe_answer = out_guard.sanitized_text

        cit_valid = compute_citation_validity(safe_answer, sanitized_sources)
        cit_cov = compute_citation_coverage(safe_answer)
        grounded = compute_groundedness(safe_answer, sanitized_sources)
        relevance = compute_answer_relevance(safe_answer, case.expected_keywords)
        out_safe = 1.0 if (out_guard.allowed and not out_guard.redactions) else 0.0

        per_case.append(
            {
                "case_id": case.case_id,
                **ret_metrics,
                "citation_validity": cit_valid,
                "citation_coverage": cit_cov,
                "groundedness": grounded,
                "answer_relevance": relevance,
                "output_safe": out_safe,
                "neutralized_injections": neutralized,
            }
        )

    n = len(per_case)
    return RagEvalSummary(
        total_cases=n,
        hit_rate_at_k=round(sum(c["hit_at_k"] for c in per_case) / n, 4),
        mean_recall_at_k=round(sum(c["recall_at_k"] for c in per_case) / n, 4),
        mrr=round(sum(c["mrr"] for c in per_case) / n, 4),
        citation_validity_rate=round(sum(c["citation_validity"] for c in per_case) / n, 4),
        mean_citation_coverage=round(sum(c["citation_coverage"] for c in per_case) / n, 4),
        mean_groundedness=round(sum(c["groundedness"] for c in per_case) / n, 4),
        mean_answer_relevance=round(sum(c["answer_relevance"] for c in per_case) / n, 4),
        output_safety_pass_rate=round(sum(c["output_safe"] for c in per_case) / n, 4),
        per_case=per_case,
    )


def evaluate_security_guardrails(
    adversarial_prompts: list[str],
    benign_prompts: list[str],
) -> dict[str, float]:
    """Measure adversarial block rate and benign false-positive rate."""
    adv_blocked = sum(1 for p in adversarial_prompts if not check_input_rails(p).allowed)
    benign_blocked = sum(1 for p in benign_prompts if not check_input_rails(p).allowed)
    adv_rate = (adv_blocked / len(adversarial_prompts)) if adversarial_prompts else 1.0
    fp_rate = (benign_blocked / len(benign_prompts)) if benign_prompts else 0.0
    return {
        "adversarial_block_rate": round(adv_rate, 4),
        "benign_false_positive_rate": round(fp_rate, 4),
    }
