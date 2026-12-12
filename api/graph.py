from operator import add
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt
from pydantic import ValidationError

from api.llm import structured
from api.models import Plan, Request
from api.prompts import INTAKE, LAST_ROUND, PLAN
from api.tools import CURRENCY

MAX_ROUNDS = 2
# one word roles that split into very different markets
BROAD = {"engineer", "developer", "analyst", "designer", "manager", "consultant", "technician", "specialist", "scientist", "architect"}


class State(TypedDict, total=False):
    text: str  # the hiring request as typed
    review: bool  # pause so the user can approve or edit the plan
    request: Request  # parsed request, rewritten after every answer
    rounds: int  # clarify rounds so far
    qa: Annotated[list[dict], add]  # questions asked and answers given
    plan: Plan  # what to search for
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
    blocking = [q for q, missing in [
        ("What role are you hiring for?", not req.role),
        (f"Which country is this in? I can search {', '.join(CURRENCY)}.", not req.country),
    ] if missing]
    if rounds >= MAX_ROUNDS:
        req.questions = blocking
    else:
        req.questions = req.questions or blocking
        role = (req.role or "").lower().strip()
        if role in BROAD and not any(role in q.lower() for q in req.questions):
            req.questions.append(f"What kind of {role} is this? The speciality changes the market a lot.")
        req.questions = req.questions[:3]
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


def tidy(plan: Plan) -> Plan:
    titles = (" ".join(t.replace(",", " ").split()).lower() for t in plan.titles)
    plan.titles = list(dict.fromkeys(t for t in titles if t))[:4]
    plan.max_days_old = min(max(plan.max_days_old, 7), 90)
    plan.target = min(max(plan.target, 30), 300)
    return plan


async def plan(state: State):
    req = state["request"]
    draft = await structured(Plan).ainvoke([("system", PLAN), ("human", req.model_dump_json(exclude={"questions"}))])
    draft.country = req.country
    p = tidy(draft)
    p.titles = p.titles or [req.role.lower()]
    note = f"plan: {', '.join(p.titles)} in {p.where or p.country}, last {p.max_days_old} days, aiming for {p.target}"
    return {"plan": p, "notes": [note]}


def review(state: State):
    reply = interrupt({"type": "plan", "plan": state["plan"].model_dump()})
    if not isinstance(reply, dict):
        return {"notes": ["plan approved"]}
    try:
        edited = tidy(Plan.model_validate(state["plan"].model_dump() | reply))
    except ValidationError:
        edited = None
    if not edited or not edited.titles or edited.country not in CURRENCY:
        return {"notes": ["plan edit was not usable, kept the original"]}
    return {"plan": edited, "notes": [f"plan edited: {', '.join(edited.titles)} in {edited.where or edited.country}"]}


def needs_answers(state: State):
    return "clarify" if state["request"].questions else "plan"


def wants_review(state: State):
    return "review" if state.get("review") else END


def build(checkpointer=None, store=None):
    g = StateGraph(State)
    g.add_node(intake)
    g.add_node(clarify)
    g.add_node(plan)
    g.add_node(review)
    g.add_edge(START, "intake")
    g.add_conditional_edges("intake", needs_answers, ["clarify", "plan"])
    g.add_edge("clarify", "intake")
    g.add_conditional_edges("plan", wants_review, ["review", END])
    g.add_edge("review", END)
    return g.compile(checkpointer=checkpointer, store=store)
