import asyncio
import uuid

import httpx
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.store.memory import InMemoryStore
from langgraph.types import Command

from api.graph import Context, build
from api.models import Draft, Request

from tests.conftest import postings


def many(n, prefix=""):
    return lambda req: httpx.Response(200, json={"count": n, "results": postings(min(n, 50), prefix + req.url.path)})


async def go(graph, payload, thread=None, user="u1"):
    config = {"configurable": {"thread_id": thread or uuid.uuid4().hex}}
    await graph.ainvoke(payload, config, context=Context(user_id=user))
    return config, await graph.aget_state(config)


def test_clear_request_runs_to_a_brief_without_pausing(llm, adzuna):
    calls = adzuna(many(80))
    _, state = asyncio.run(go(build(InMemorySaver()), {"text": "data engineer in austin"}))
    assert not state.interrupts
    brief = state.values["brief"]
    assert brief.notes.postings_analysed == 50 and len(calls) == 1
    assert brief.recommendation.skills == ["PostgreSQL"]
    # two batches of 25 went through the analyse workers
    assert sum("batch" in n for n in state.values["notes"]) == 2


def test_vague_request_pauses_and_resumes_on_the_same_thread(llm, adzuna):
    adzuna(many(80))
    vague = Request(role="engineer", location="Texas", country="us", seniority=None, work_mode=None, currency=None, questions=["Do you mean all of Texas or one city?"], assumptions=[])
    clear = vague.model_copy(update={"role": "software engineer", "location": "Austin", "questions": []})
    llm["Request"] = lambda m: clear if "Earlier questions" in m[-1][1] else vague

    async def flow():
        graph = build(InMemorySaver())
        config, state = await go(graph, {"text": "engineer in texas"})
        ask = state.interrupts[0].value
        # the code adds the speciality question for one word roles
        assert ask["type"] == "clarify" and len(ask["questions"]) == 2
        await graph.ainvoke(Command(resume=["austin", "software"]), config, context=Context(user_id="u1"))
        return await graph.aget_state(config)

    state = asyncio.run(flow())
    assert not state.interrupts and state.values["rounds"] == 1
    assert [x["a"] for x in state.values["qa"]] == ["austin", "software"]
    assert state.values["brief"].notes.questions == state.values["qa"]


def test_plan_review_pause_accepts_an_edit(llm, adzuna):
    calls = adzuna(many(80))

    async def flow():
        graph = build(InMemorySaver())
        config, state = await go(graph, {"text": "data engineer in austin", "review": True})
        assert state.interrupts[0].value["type"] == "plan"
        await graph.ainvoke(Command(resume={"titles": ["Analytics Engineer", "analytics engineer"]}), config, context=Context(user_id="u1"))
        return await graph.aget_state(config)

    state = asyncio.run(flow())
    assert state.values["plan"].titles == ["analytics engineer"]
    assert "title_only=analytics+engineer" in str(calls[0].url)
    assert state.values["brief"].role == "analytics engineer"


def test_too_few_postings_broadens_twice_then_carries_on(llm, adzuna):
    calls = adzuna(many(5))
    _, state = asyncio.run(go(build(InMemorySaver()), {"text": "data engineer in austin"}))
    notes = state.values["notes"]
    assert state.values["attempts"] == 3 and len(calls) == 3
    assert any("matching descriptions too" in n for n in notes)
    assert any("widening the search to Texas" in n for n in notes)
    assert any("retries used up" in n for n in notes)
    assert "what=data+engineer" in str(calls[1].url) and "where=texas" in str(calls[2].url)
    assert state.values["brief"].location == "Texas (too few in Austin)"


def test_zero_postings_still_gives_a_brief(llm, adzuna):
    adzuna(lambda req: httpx.Response(200, json={"count": 0, "results": []}))
    _, state = asyncio.run(go(build(InMemorySaver()), {"text": "lighthouse keeper in austin"}))
    brief = state.values["brief"]
    assert brief.notes.postings_analysed == 0 and brief.insights == []
    assert brief.outlook.label == "Hard to fill"


def test_adzuna_down_ends_with_a_brief_not_a_crash(llm, adzuna):
    adzuna(lambda req: httpx.Response(429))
    _, state = asyncio.run(go(build(InMemorySaver()), {"text": "data engineer in austin"}))
    assert state.values["failed"].startswith("error:")
    assert any("every search failed" in d for d in state.values["brief"].notes.decisions)


def test_numbers_not_in_the_facts_never_reach_the_brief(llm, adzuna):
    adzuna(many(80))
    llm["Draft"] = lambda m: Draft(
        summary="Pay sits near USD 123,456.",
        insights=[{"finding": "50 postings were analysed.", "facts": ["F1"]}, {"finding": "Pay rose by 9,876 this year.", "facts": ["F6"]}],
        title="Data Engineer", skills=["PostgreSQL", "Rust"], outlook={"label": "Competitive", "reason": "many employers"},
    )
    _, state = asyncio.run(go(build(InMemorySaver()), {"text": "data engineer in austin"}))
    brief = state.values["brief"]
    assert [i.finding for i in brief.insights] == ["50 postings were analysed."]
    assert brief.insights[0].postings == 50 and brief.insights[0].confidence == "high"
    assert "123,456" not in brief.summary
    assert brief.recommendation.skills == ["PostgreSQL"]
    assert any("could not be traced" in d for d in brief.notes.decisions)


def test_country_is_remembered_across_runs(llm, adzuna):
    adzuna(many(80))
    llm["Request"] = lambda m: Request(role="data engineer", location="Cambridge", country="gb" if "manchester" in m[-1][1] else None, seniority=None, work_mode=None, currency="GBP" if "manchester" in m[-1][1] else None, questions=[], assumptions=[])

    async def flow():
        graph = build(InMemorySaver(), InMemoryStore())
        await go(graph, {"text": "data engineer in manchester"}, user="piyush")
        _, mine = await go(graph, {"text": "data engineer in cambridge"}, user="piyush")
        _, other = await go(graph, {"text": "data engineer in cambridge"}, user="someone else")
        return mine, other

    mine, other = asyncio.run(flow())
    assert not mine.interrupts and mine.values["request"].country == "gb"
    assert any("remembered from earlier runs" in n for n in mine.values["notes"])
    # a new user has nothing remembered, so the unclear country gets asked
    assert other.interrupts and "Which country" in other.interrupts[0].value["questions"][0]
