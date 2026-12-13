import asyncio
import os
from collections import Counter
from contextlib import asynccontextmanager
from dataclasses import dataclass
from operator import add
from pathlib import Path
from typing import Annotated, TypedDict

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.store.sqlite.aio import AsyncSqliteStore
from langgraph.types import Send, interrupt
from pydantic import ValidationError

from api.llm import structured, with_tools
from api.brief import assumptions, compose
from api.models import Brief, Plan, Posting, Request, RunNotes, Tag, Tags
from api.prompts import ANALYSE, FETCH, INTAKE, LAST_ROUND, PLAN
from api.stats import GENERIC, level, skill_key, summarize
from api.tools import CURRENCY, PAGE_SIZE, country_code, search_jobs

MAX_ROUNDS = 2
MIN_POSTINGS = 30  # below this no finding can be high confidence
MAX_RETRIES = 2
MAX_CALLS = 6  # adzuna searches per fetch round
BATCH = 25  # postings per analyse call, sized for groq's 8k tokens a minute
PARALLEL = 4  # analyse workers running at once
# one word roles that split into very different markets
BROAD = {"engineer", "developer", "analyst", "designer", "manager", "consultant", "technician", "specialist", "scientist", "architect"}


class State(TypedDict, total=False):
    text: str  # the hiring request as typed
    review: bool  # pause so the user can approve or edit the plan
    request: Request  # parsed request, rewritten after every answer
    rounds: int  # clarify rounds so far
    qa: Annotated[list[dict], add]  # questions asked and answers given
    plan: Plan  # what to search for
    postings: list[Posting]  # deduped postings fetched so far
    total: int  # adzuna's count of matching ads for the widest single search
    searches: Annotated[list[str], add]  # every search made, for the run notes
    attempts: int  # fetch rounds so far
    failed: str  # set when a whole fetch round got only errors
    tags: Annotated[list[Tag], add]  # per posting tags from the analyse workers, merged across batches
    stats: dict  # counts, pay bands and skills worked out in code from postings and tags
    brief: Brief  # the finished brief
    notes: Annotated[list[str], add]  # what each node decided, becomes the run notes


@dataclass
class Context:
    user_id: str = "local"  # whose remembered preferences to read and save


class Batch(TypedDict):
    role: str
    index: int
    postings: list[Posting]


def user(runtime: Runtime[Context]) -> tuple[str, str]:
    return ("prefs", getattr(runtime.context, "user_id", None) or "local")


async def remembered(runtime: Runtime[Context]) -> dict:
    item = await runtime.store.aget(user(runtime), "market") if runtime.store else None
    return item.value if item else {}


async def intake(state: State, runtime: Runtime[Context]):
    rounds = state.get("rounds", 0)
    prefs = await remembered(runtime)
    prompt = state["text"]
    if state.get("qa"):
        prompt += "\n\nEarlier questions:\n" + "\n".join(f"Q: {x['q']}\nA: {x['a']}" for x in state["qa"])
    if prefs:
        prompt += f"\n\nThis user's last run was in country {prefs['country']}. Use it only to settle a country the request leaves unclear."
    if rounds >= MAX_ROUNDS:
        prompt += "\n\n" + LAST_ROUND

    req = await structured(Request).ainvoke([("system", INTAKE), ("human", prompt)])
    req.country = country_code(req.country)
    used = []
    # memory fills gaps only, anything said in the request wins
    if not req.country and country_code(prefs.get("country")):
        req.country = prefs["country"]
        used.append(f"country {req.country}")
    if not req.currency and prefs.get("currency"):
        req.currency = prefs["currency"]
        used.append(f"currency {req.currency}")
    req.currency = req.currency.upper() if req.currency else None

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
    note = f"asking {len(req.questions)} question{'s' * (len(req.questions) != 1)}" if req.questions else f"clear: {req.role} in {req.location or req.country}"
    notes = [f"used {' and '.join(used)} remembered from earlier runs"] if used else []
    return {"request": req, "notes": [*notes, note]}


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
    # commas and brackets read as separate titles or literal text on adzuna
    titles = (" ".join(t.translate(str.maketrans(",()", "   ")).split()).lower() for t in plan.titles)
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
    update = {"plan": edited, "notes": [f"plan edited: {', '.join(edited.titles)} in {edited.where or edited.country}"]}
    req = state["request"]
    if (req.role or "").lower() not in edited.titles:
        # the titles the user settled on are what relevance and the brief get judged against
        update["request"] = req.model_copy(update={"role": edited.titles[0]})
        update["notes"].append(f"role is now {edited.titles[0]}, from the edited titles")
    return update


def dedupe(postings: list[Posting]) -> list[Posting]:
    seen, out = set(), []
    for p in postings:
        # the same ad often comes back under a new id from another board
        key = (p.title.lower(), (p.company or "").lower(), (p.location or "").lower())
        if p.id not in seen and key not in seen:
            seen.update([p.id, key])
            out.append(p)
    return out


async def fetch(state: State):
    p = state["plan"]
    scope = {"country": p.country, "where": p.where, "max_days_old": p.max_days_old, "title_only": p.title_only}
    found = list(state.get("postings", []))
    total, searches, errors, calls = state.get("total", 0), [], [], 0
    pages = {}  # (title, page) -> matching total adzuna reported
    model = with_tools([search_jobs])

    def call(title, page):
        pages[(title, page)] = 0
        return {"name": "search_jobs", "id": f"{title}-{page}", "type": "tool_call", "args": scope | {"title": title, "page": page}}

    # the model picks titles and pages from a running log, code holds the scope and the budget
    while calls < MAX_CALLS:
        untried = [t for t in p.titles if (t, 1) not in pages]
        ai = await model.ainvoke([("system", FETCH), ("human", (
            f"Plan: {p.model_dump_json()}\n"
            f"Postings collected: {len(dedupe(found))} of {p.target}\n"
            f"Titles not searched yet: {untried or 'none'}\n"
            "Searches so far:\n" + ("\n".join(searches) or "none")
        ))])
        batch = []
        for a in [c["args"] for c in ai.tool_calls]:
            title, page = " ".join(str(a.get("title") or "").lower().split()), int(a.get("page") or 1)
            known = pages.get((title, 1))
            # skip repeats and pages past what adzuna said it has
            if not title or (title, page) in pages or (known is not None and (page - 1) * PAGE_SIZE >= known):
                continue
            batch.append(call(title, page))
        # every plan title gets searched even if the model stops early or answers in text
        batch = (batch or [call(t, 1) for t in untried])[: MAX_CALLS - calls]
        if not batch:
            break

        calls += len(batch)
        results = await asyncio.gather(*(search_jobs.ainvoke(c) for c in batch))
        for c, res in zip(batch, results):
            a = c["args"]
            scope_note = f"{a['max_days_old']} days" + ("" if a["title_only"] else ", descriptions too")
            searches.append(f"'{a['title']}' in {a['where'] or a['country']} ({scope_note}), {res.content}")
            if res.artifact:
                pages[(a["title"], a["page"])] = res.artifact["total"]
                total = max(total, res.artifact["total"])
                found += res.artifact["postings"]
            else:
                errors.append(res.content)
        # adzuna already retried each one, hammering it again will not help
        if len(dedupe(found)) >= p.target or all(not r.artifact for r in results):
            break

    postings = dedupe(found)
    attempts = state.get("attempts", 0) + 1
    note = f"round {attempts}: {calls} search{'es' * (calls != 1)}, {len(postings)} postings after dropping {len(found) - len(postings)} duplicates"
    update = {"postings": postings, "total": total, "searches": searches, "attempts": attempts, "notes": [note]}
    if errors and len(errors) == calls:
        update["failed"] = errors[0]
        update["notes"].append(f"every search failed ({errors[0]}), carrying on with what we have")
    elif len(postings) < MIN_POSTINGS and attempts > MAX_RETRIES:
        update["notes"].append(f"retries used up, carrying on with {len(postings)} postings")
    return update


def tidy_tag(t: Tag, noise: set[str]) -> Tag:
    period = (t.pay_period or "").lower()
    period = {"hourly": "hour", "daily": "day", "weekly": "week", "monthly": "month", "annual": "year", "yearly": "year"}.get(period, period)
    return t.model_copy(update={
        "skills": [x for x in t.skills if skill_key(x) not in noise],
        "seniority": level(t.seniority) if t.seniority else None,
        "pay_period": period if period in ("hour", "day", "week", "month", "year") else None,
    })


async def analyse(batch: Batch):
    todo = {p.id: p for p in batch["postings"]}
    tags, error, tries = [], None, 0
    noise = GENERIC | {skill_key(w) for w in batch["role"].split()}  # "backend" is not a skill for a backend engineer
    # models sometimes stop part way through a list, so ask again for whatever is missing, starting on the other provider
    while todo and tries < 3:
        text = "\n\n".join(f"[{p.id}] {p.title} | {p.company or 'unknown'} | {p.location or ''}\n{p.snippet}" for p in todo.values())
        try:
            out = await structured(Tags, lead=batch["index"] + tries).ainvoke([("system", ANALYSE), ("human", f"Role: {batch['role']}\n\n{text}")])
        except Exception as e:
            out, error = Tags(postings=[]), e.__class__.__name__
        tries += 1
        for t in out.postings:
            if t.id in todo:
                tags.append(tidy_tag(t, noise))
                del todo[t.id]

    note = f"batch {batch['index'] + 1}: tagged {len(tags)} of {len(batch['postings'])} postings"
    if tries > 1:
        note += f" in {tries} tries"
    if todo:
        # the rest still count for volume and pay, only skills and seniority leave them out
        note += f", {len(todo)} left untagged" + (f" ({error})" if error else "")
    return {"tags": tags, "notes": [note]}


def aggregate(state: State):
    postings = state.get("postings", [])
    tags = {t.id: t for t in state.get("tags", [])}
    off = {i for i, t in tags.items() if not t.relevant}
    kept = [p for p in postings if p.id not in off]
    notes = []
    if postings and not kept:
        kept = postings
        notes.append("every posting looked off topic, kept them all rather than report nothing")
    elif off:
        examples = list(dict.fromkeys(p.title for p in postings if p.id in off))[:3]
        notes.append(f"left out {len(off)} off topic postings, e.g. {', '.join(examples)}")

    req = state["request"]
    stats = summarize(kept, tags, CURRENCY[state["plan"].country], level(req.seniority) if req.seniority else None)
    pay = stats["salary"]
    notes.append(f"{len(kept)} postings analysed, {stats['tagged']} tagged, {pay['disclosed']} show advertised pay")
    return {"stats": stats, "notes": notes}


async def write(state: State, runtime: Runtime[Context]):
    req, plan, stats = state["request"], state["plan"], state["stats"]
    role = f"{req.seniority} {req.role}" if req.seniority else req.role
    area = (plan.where.title() if plan.where.islower() else plan.where) if plan.where else f"all of {plan.country.upper()}"
    notes = RunNotes(
        questions=state.get("qa", []),
        searches=state.get("searches", []),
        postings_fetched=len(state.get("postings", [])),
        postings_analysed=stats["postings"],
        assumptions=[*req.assumptions, *assumptions(stats, req.currency)],
        decisions=list(state.get("notes", [])),
    )
    seen = len(notes.decisions)
    place = req.location or area
    if req.location and area.lower() != req.location.lower() and any("widening the search" in n for n in notes.decisions):
        # the search grew past the town, the header should say what it covers
        place = f"{area} (too few in {req.location})"
    brief = await compose(stats, state.get("total", 0), role, place, area, req.seniority, notes)
    if runtime.store:
        # the next run can settle an unclear country or currency from these
        prefs = await remembered(runtime)
        await runtime.store.aput(user(runtime), "market", {"country": plan.country, "currency": req.currency or prefs.get("currency")})
    return {"brief": brief, "notes": [*brief.notes.decisions[seen:], f"brief written: {brief.outlook.label}, {len(brief.insights)} insights"]}


def broaden(state: State):
    p = state["plan"].model_copy()
    found = f"only {len(state['postings'])} postings" if state["postings"] else "no postings"
    if state["attempts"] == 1:
        p.title_only = False
        p.max_days_old = min(p.max_days_old * 2, 90)
        note = f"{found}, now matching descriptions too and looking back {p.max_days_old} days"
    else:
        # adzuna areas run country, region, county, town
        regions = Counter(x.area[1] for x in state["postings"] if len(x.area) > 1)
        region = regions.most_common(1)[0][0] if regions else ""
        p.where = region if region and p.where and region.lower() != p.where.lower() else None
        note = f"still {found}, widening the search to {p.where or 'the whole country'}"
    return {"plan": p, "notes": [note]}


def needs_answers(state: State):
    return "clarify" if state["request"].questions else "plan"


def wants_review(state: State):
    return "review" if state.get("review") else "fetch"


def enough_postings(state: State):
    postings = state["postings"]
    if not state.get("failed") and len(postings) < MIN_POSTINGS and state["attempts"] <= MAX_RETRIES:
        return "broaden"
    # one analyse worker per batch, side by side; with nothing to analyse go straight to the numbers
    role = state["request"].role
    batches = [postings[i:i + BATCH] for i in range(0, len(postings), BATCH)]
    return [Send("analyse", {"role": role, "index": i, "postings": b}) for i, b in enumerate(batches)] or "aggregate"


def build(checkpointer=None, store=None):
    g = StateGraph(State, context_schema=Context)
    g.add_node(intake)
    g.add_node(clarify)
    g.add_node(plan)
    g.add_node(review)
    g.add_node(fetch)
    g.add_node(broaden)
    g.add_node(analyse)
    g.add_node(aggregate)
    g.add_node(write)
    g.add_edge(START, "intake")
    g.add_conditional_edges("intake", needs_answers, ["clarify", "plan"])
    g.add_edge("clarify", "intake")
    g.add_conditional_edges("plan", wants_review, ["review", "fetch"])
    g.add_edge("review", "fetch")
    g.add_conditional_edges("fetch", enough_postings, ["broaden", "analyse", "aggregate"])
    g.add_edge("broaden", "fetch")
    g.add_edge("analyse", "aggregate")
    g.add_edge("aggregate", "write")
    g.add_edge("write", END)
    return g.compile(checkpointer=checkpointer, store=store).with_config(max_concurrency=PARALLEL)


@asynccontextmanager
async def open_graph(path: str | None = None):
    # one sqlite file keeps paused runs and user preferences across restarts
    path = path or os.getenv("DB_PATH", "data/scout.db")
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    async with AsyncSqliteSaver.from_conn_string(path) as saver, AsyncSqliteStore.from_conn_string(path) as store:
        await store.setup()
        yield build(saver, store)
