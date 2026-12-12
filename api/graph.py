from operator import add
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

from api.llm import structured
from api.models import Request
from api.prompts import INTAKE, LAST_ROUND
from api.tools import CURRENCY

MAX_ROUNDS = 2


class State(TypedDict, total=False):
    text: str  # the hiring request as typed
    request: Request  # parsed request, rewritten after every answer
    rounds: int  # clarify rounds so far
    qa: Annotated[list[dict], add]  # questions asked and answers given
    notes: Annotated[list[str], add]  # what each node decided, becomes the run notes


async def intake(state: State):
    rounds = state.get("rounds", 0)
    prompt = state["text"]
    if state.get("qa"):
        prompt += "\n\nEarlier questions:\n" + "\n".join(f"Q: {x['q']}\nA: {x['a']}" for x in state["qa"])
    if rounds >= MAX_ROUNDS:
        prompt += "\n\n" + LAST_ROUND

    req = await structured(Request).ainvoke([("system", INTAKE), ("human", prompt)])
    req.country = (req.country or "").lower()
    if req.country not in CURRENCY:
        req.country = None

    # role and country block the search, so these get asked even after the last round
    gaps = [q for q, missing in [
        ("What role are you hiring for?", not req.role),
        (f"Which country is this in? I can search {', '.join(CURRENCY)}.", not req.country),
    ] if missing]
    req.questions = gaps if rounds >= MAX_ROUNDS else (req.questions or gaps)[:3]
    if req.country:
        req.currency = (req.currency or CURRENCY[req.country]).upper()

    note = f"asking {len(req.questions)} question(s)" if req.questions else f"clear: {req.role} in {req.location or req.country}"
    return {"request": req, "notes": [note]}


def clarify(state: State):
    questions = state["request"].questions
    answers = interrupt({"type": "clarify", "questions": questions})
    if not isinstance(answers, list):
        answers = [answers]
    answers = [str(a).strip() for a in answers] + [""] * len(questions)
    return {
        "qa": [{"q": q, "a": a} for q, a in zip(questions, answers)],
        "rounds": state.get("rounds", 0) + 1,
    }


def needs_answers(state: State):
    return "clarify" if state["request"].questions else END


def build(checkpointer=None, store=None):
    g = StateGraph(State)
    g.add_node(intake)
    g.add_node(clarify)
    g.add_edge(START, "intake")
    g.add_conditional_edges("intake", needs_answers, ["clarify", END])
    g.add_edge("clarify", "intake")
    return g.compile(checkpointer=checkpointer, store=store)
