import json

import httpx
import pytest
from fastapi.testclient import TestClient

from api import graph
from tests.conftest import postings


def events(res) -> list[tuple[str, dict]]:
    out = []
    for block in res.text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines() if not line.startswith(":"))
        out.append((lines.get("event", "message"), json.loads(lines["data"])))
    return out


@pytest.fixture
def client(llm, adzuna, monkeypatch, tmp_path):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "scout.db"))
    adzuna(lambda req: httpx.Response(200, json={"count": 60, "results": postings(50, req.url.path)}))
    from api.main import app
    with TestClient(app) as c:
        yield c


def test_health(client):
    assert client.get("/health").json() == {"ok": True}


def test_run_streams_steps_then_the_brief(client):
    res = client.post("/runs", json={"text": "data engineer in austin"})
    assert res.headers["content-type"].startswith("text/event-stream")
    evs = events(res)
    assert evs[0][0] == "run" and evs[-1][0] == "brief"
    assert {"intake", "plan", "fetch", "analyse", "aggregate", "write"} <= {d["node"] for e, d in evs if e == "step"}
    done = evs[-1][1]
    assert done["status"] == "done" and done["brief"]["notes"]["postings_analysed"] == 50
    assert len(done["postings"]) == 50 and "snippet" not in done["postings"][0]
    assert client.get(f"/runs/{done['run']}").json()["status"] == "done"


def test_plan_pause_then_resume_on_the_same_run(client):
    evs = events(client.post("/runs", json={"text": "data engineer in austin", "review": True}))
    kind, paused = evs[-1]
    assert kind == "pause" and paused["pause"]["type"] == "plan"
    run = paused["run"]
    assert client.get(f"/runs/{run}").json()["status"] == "paused"
    evs = events(client.post(f"/runs/{run}/resume", json={"answer": {"titles": ["analytics engineer"]}}))
    assert evs[-1][0] == "brief" and evs[-1][1]["run"] == run
    assert client.post(f"/runs/{run}/resume", json={}).status_code == 409


def test_unknown_run(client):
    assert client.get("/runs/nope").status_code == 404
    assert client.post("/runs/nope/resume", json={}).status_code == 404


def test_errors_end_the_stream_with_an_error_event(client, llm):
    def broken(m):
        raise RuntimeError("both providers down")
    llm["Plan"] = broken
    evs = events(client.post("/runs", json={"text": "data engineer in austin"}))
    assert evs[-1] == ("error", {"message": "RuntimeError: both providers down"})


def test_bad_input_is_rejected(client):
    assert client.post("/runs", json={"text": ""}).status_code == 422
