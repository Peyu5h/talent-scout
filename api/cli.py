import argparse
import asyncio
import uuid

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command

from api.brief import markdown
from api.graph import build


def answer(ask: dict):
    if ask["type"] == "clarify":
        return [input(f"\n{q}\n> ") for q in ask["questions"]]
    print("\nsearch plan")
    for k, v in ask["plan"].items():
        print(f"  {k}: {', '.join(v) if isinstance(v, list) else v}")
    edit = input("enter to approve, or type new titles separated by commas\n> ").strip()
    return {"titles": edit.split(",")} if edit else True


async def main():
    ap = argparse.ArgumentParser(description="talent market scout")
    ap.add_argument("request", help='e.g. "senior data engineer in austin"')
    ap.add_argument("--review", action="store_true", help="approve the search plan before fetching")
    ap.add_argument("--json", metavar="FILE", help="also save the brief as json")
    args = ap.parse_args()

    graph = build(InMemorySaver())
    config = {"configurable": {"thread_id": uuid.uuid4().hex}}
    payload = {"text": args.request, "review": args.review}
    while True:
        async for update in graph.astream(payload, config, stream_mode="updates"):
            for node, out in update.items():
                if isinstance(out, dict):
                    for note in out.get("notes", []):
                        print(f"[{node}] {note}")
        state = await graph.aget_state(config)
        if not state.interrupts:
            break
        payload = Command(resume=answer(state.interrupts[0].value))

    brief = state.values["brief"]
    print("\n" + markdown(brief))
    if args.json:
        with open(args.json, "w") as f:
            f.write(brief.model_dump_json(indent=2))


if __name__ == "__main__":
    asyncio.run(main())
