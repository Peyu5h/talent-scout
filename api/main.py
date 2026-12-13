import os
import uuid
from contextlib import asynccontextmanager
from typing import Annotated, Any

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.sse import EventSourceResponse, ServerSentEvent
from langgraph.types import Command
from pydantic import BaseModel, Field

from api.brief import markdown
from api.graph import Context, open_graph


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with open_graph() as graph:
        app.state.graph = graph
        yield


app = FastAPI(title="talent market scout", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "http://localhost:5173").split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class Start(BaseModel):
    text: str = Field(min_length=3, max_length=500)
    review: bool = False  # pause on the search plan
    user: str = Field("anonymous", max_length=64)  # whose remembered preferences to use


class Resume(BaseModel):
    answer: list[str] | dict | bool | None = None  # answers, a plan edit, true to approve; empty continues a cut-off run
    user: str = Field("anonymous", max_length=64)


def config(run_id: str) -> dict:
    return {"configurable": {"thread_id": run_id}}


def snapshot(run_id: str, state) -> dict:
    v = state.values
    out = {"run": run_id, "text": v.get("text", ""), "notes": v.get("notes", [])}
    if state.interrupts:
        return out | {"status": "paused", "pause": state.interrupts[0].value}
    if brief := v.get("brief"):
        return out | {
            "status": "done",
            "brief": brief.model_dump(),
            "markdown": markdown(brief),
            "stats": v["stats"],
            "postings": [p.model_dump(exclude={"snippet"}) for p in v.get("postings", [])],
            "off_topic": [t.id for t in v.get("tags", []) if not t.relevant],
        }
    # a stream that was cut off leaves work pending, resume with no answer picks it up
    return out | {"status": "stopped" if state.next else "empty"}


async def stream(payload, run_id: str, user: str):
    graph = app.state.graph
    yield ServerSentEvent(data={"run": run_id}, event="run")
    try:
        async for update in graph.astream(payload, config(run_id), context=Context(user_id=user), stream_mode="updates"):
            for node, out in update.items():
                for note in out.get("notes", []) if isinstance(out, dict) else []:
                    yield ServerSentEvent(data={"node": node, "note": note}, event="step")
        snap = snapshot(run_id, await graph.aget_state(config(run_id)))
        yield ServerSentEvent(data=snap, event="pause" if snap["status"] == "paused" else "brief")
    except Exception as e:
        # the stream always ends with an event the client can show, never a dropped connection
        yield ServerSentEvent(data={"message": f"{type(e).__name__}: {e}"[:400]}, event="error")


@app.get("/health")
async def health():
    return {"ok": True}


@app.post("/runs", response_class=EventSourceResponse)
async def start(body: Start):
    run_id = uuid.uuid4().hex
    async for event in stream({"text": body.text.strip(), "review": body.review}, run_id, body.user):
        yield event


async def next_input(run_id: str, body: Resume) -> Any:
    # checked before the stream opens, so a bad id still gets a real status code
    state = await app.state.graph.aget_state(config(run_id))
    if not state.values:
        raise HTTPException(404, "no such run")
    if state.interrupts:
        return Command(resume=body.answer if body.answer is not None else True)
    if state.next:
        return None
    raise HTTPException(409, "this run has already finished")


@app.post("/runs/{run_id}/resume", response_class=EventSourceResponse)
async def resume(run_id: str, body: Resume, payload: Annotated[Any, Depends(next_input)]):
    async for event in stream(payload, run_id, body.user):
        yield event


@app.get("/runs/{run_id}")
async def get_run(run_id: str):
    state = await app.state.graph.aget_state(config(run_id))
    if not state.values:
        raise HTTPException(404, "no such run")
    return snapshot(run_id, state)
