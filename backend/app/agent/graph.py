from langgraph.graph import END, START, StateGraph

from app.agent.nodes import (
    deep_think_synthesize_node,
    planner_node,
    reflect_node,
    research_node,
    synthesize_node,
)
from app.agent.state import ResearchState


def _route_after_research(state: ResearchState) -> str:
    """Route to deep_think path or standard synthesis based on reasoning_mode."""
    if state.get("error") or state.get("guardrail_blocked"):
        return "synthesize"
    if (state.get("reasoning_mode") or "standard") == "deep_think":
        return "reflect"
    return "synthesize"


def build_research_graph() -> StateGraph:
    graph = StateGraph(ResearchState)

    graph.add_node("plan", planner_node)
    graph.add_node("research", research_node)
    graph.add_node("reflect", reflect_node)                          # deep_think only
    graph.add_node("deep_think_synthesize", deep_think_synthesize_node)  # deep_think only
    graph.add_node("synthesize", synthesize_node)                    # standard

    graph.add_edge(START, "plan")
    graph.add_edge("plan", "research")

    # After research: branch on reasoning_mode
    graph.add_conditional_edges(
        "research",
        _route_after_research,
        {
            "reflect": "reflect",
            "synthesize": "synthesize",
        },
    )

    graph.add_edge("reflect", "deep_think_synthesize")
    graph.add_edge("deep_think_synthesize", END)
    graph.add_edge("synthesize", END)

    return graph.compile()


research_graph = build_research_graph()


async def run_research(
    query: str,
    session_id: str | None = None,
    prefetched_sources: list[dict] | None = None,
    reasoning_mode: str = "standard",
    chat_history: list[dict] | None = None,
) -> dict:
    if not query or not query.strip():
        raise ValueError("A research query is required.")

    initial_state: dict = {
        "query": query.strip(),
        "reasoning_mode": reasoning_mode,
        "messages": [],
        "prefetched_sources": prefetched_sources or [],
        "chat_history": chat_history or [],
    }
    if session_id:
        initial_state["session_id"] = session_id

    return await research_graph.ainvoke(initial_state)
