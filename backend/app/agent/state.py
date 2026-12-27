from typing import Annotated, TypedDict

from langchain_core.messages import BaseMessage
from langgraph.graph.message import add_messages


def merge_lists(left: list[str], right: list[str]) -> list[str]:
    return right if right else left


class ResearchState(TypedDict, total=False):
    query: str
    session_id: str | None
    reasoning_mode: str          # "standard" | "deep_think"
    chat_history: list[dict]     # prior conversation turns [{"role": "user"|"assistant", "content": "..."}]
    prefetched_sources: list[dict]
    plan: Annotated[list[str], merge_lists]
    sub_questions: list[str]     # deep_think: decomposed sub-hypotheses
    conflicts: list[str]         # deep_think: detected conflicting claims
    sources: list[dict]
    key_findings: list[str]
    answer: str
    error: str | None
    guardrail_blocked: bool
    guardrail_reason: str | None
    messages: Annotated[list[BaseMessage], add_messages]