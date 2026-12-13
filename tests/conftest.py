import json
import re
from pathlib import Path

import httpx
import pytest
from langchain_core.messages import AIMessage

import api
from api import brief, graph, tools
from api.models import Draft, Plan, Request, Tag, Tags

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "adzuna.json").read_text())


def postings(n: int, prefix: str = "") -> list[dict]:
    # n distinct ads built from the fixture, so dedupe keeps them all
    rows = []
    for i in range(n):
        r = dict(FIXTURE["results"][i % len(FIXTURE["results"])])
        r["id"] = f"{prefix}{i}"
        r["company"] = {"display_name": f"company {prefix}{i}"}
        rows.append(r)
    return rows


class Fake:
    def __init__(self, reply):
        self.reply = reply

    async def ainvoke(self, messages):
        return self.reply(messages)


def tags(messages):
    ids = re.findall(r"^\[([^\]]+)\]", messages[-1][1], re.M)
    return Tags(postings=[Tag(id=i, relevant=True, seniority=None, skills=["Postgres", "python"], pay_period=None, work_mode=None) for i in ids])


@pytest.fixture
def llm(monkeypatch):
    # one reply per schema, tests swap in their own
    replies = {
        "Request": lambda m: Request(role="data engineer", location="Austin", country="us", seniority=None, work_mode=None, currency=None, questions=[], assumptions=[]),
        "Plan": lambda m: Plan(titles=["data engineer"], where="Austin", country="us", max_days_old=30, target=100, title_only=True),
        "Tags": tags,
        "Draft": lambda m: Draft(summary="Demand is steady.", insights=[{"finding": "Most ads want PostgreSQL.", "facts": ["F1"]}], title="Data Engineer", skills=["PostgreSQL"], outlook={"label": "Competitive", "reason": "many employers"}),
    }
    fake = lambda schema, lead=0: Fake(lambda m: replies[schema.__name__](m))
    monkeypatch.setattr(graph, "structured", fake)
    monkeypatch.setattr(brief, "structured", fake)
    # a model that never calls the tool, so fetch falls back to searching each plan title itself
    monkeypatch.setattr(graph, "with_tools", lambda t: Fake(lambda m: AIMessage(content="")))
    return replies


@pytest.fixture
def adzuna(monkeypatch, tmp_path):
    # point the client at a handler the test sets, no network and a fresh cache
    monkeypatch.setenv("ADZUNA_APP_ID", "test")
    monkeypatch.setenv("ADZUNA_APP_KEY", "test")
    monkeypatch.setattr(tools, "CACHE", tmp_path)
    monkeypatch.setattr(tools, "BACKOFF", 0)
    calls = []
    state = {"handler": lambda req: httpx.Response(200, json=FIXTURE)}

    def route(req):
        calls.append(req)
        return state["handler"](req)

    monkeypatch.setattr(tools, "client", httpx.AsyncClient(base_url="https://api.adzuna.com/v1/api/jobs", transport=httpx.MockTransport(route)))

    def use(handler):
        state["handler"] = handler
        return calls

    return use
