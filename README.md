# Talent Scout

A hiring request goes in ("need an engineer in Texas"), a market brief comes out: how many jobs are open,
what they pay, which skills employers ask for and how hard the hire looks. It asks when the request is
unclear, lets you approve the search plan, reads live postings from Adzuna, and every number in the brief
points back to the postings behind it.

LangGraph and LangChain for the agent, FastAPI for the API, React and Vite for the page.

## Running it

```bash
cp .env.example .env    # Adzuna app id and key, a Groq key, optionally Cloudflare as a fallback
uv sync
uv run uvicorn api.main:app --reload      # http://localhost:8000
uv run pytest
```

```bash
cd web
npm install
npm run dev             # http://localhost:5173, talks to localhost:8000
```

Python 3.13 and Node 20+. Try "Need someone for our shop" to see the questions, or "Senior backend engineer
in London" for a run that goes straight through.

`samples/` has two real runs, each brief as JSON and Markdown. `clear-senior-backend-london` went straight
through. `ambiguous-engineer-texas` started as "Need an engineer in Texas", asked which city and which kind
of engineer (answered Austin and data engineer), and had analytics engineer taken off the plan before fetching.

## How it works

```mermaid
graph LR
  START --> intake
  intake -- questions --> clarify --> intake
  intake -- clear --> plan
  plan -- review on --> review --> fetch
  plan -- review off --> fetch
  fetch -- under 30 postings --> broaden --> fetch
  fetch -- one Send per 25 --> analyse --> aggregate
  fetch -- nothing to tag --> aggregate
  aggregate --> write --> END
```

**State.** One `TypedDict` in `api/graph.py`, each field commented: the request as typed and as parsed,
the questions and answers, the plan, the postings, the per posting tags, the stats and the brief. The lists
that several nodes or parallel workers write to (`qa`, `searches`, `tags`, `notes`) use an `add` reducer.
`notes` gets one line from every node and becomes the run notes.

**Routing.** Three small functions on conditional edges. `needs_answers` sends the run to `clarify` when
intake has questions. `wants_review` pauses on the plan when you ticked "Review plan". `enough_postings`
sends it to `broaden` when there are under 30 postings and retries left, otherwise fans out one `Send` per
batch of 25 postings to `analyse`.

**Pauses.** `clarify` and `review` call `interrupt()`. The API resumes the same thread with
`Command(resume=answers)`, so the run carries on from that node. Checkpoints go to SQLite, which means you
can answer after a refresh or a restart. At most 3 questions a round and 2 rounds; after that the model is
told to assume and note it, and only a missing role or country still gets asked.

**Tool calling.** `search_jobs` is a LangChain `@tool` bound to the model in `fetch`. The model picks the
titles and pages from a running log of what it has; code holds the scope, the 6 call budget and the dedupe.
Adzuna calls retry with backoff on rate limits and 5xx, and responses are cached for a day.

**Structured output.** The request, the plan, the per posting tags and the brief draft are Pydantic models
through `with_structured_output(..., strict=True)`. Groq and Cloudflare Workers AI back each other up on
any error, and parallel batches alternate which one goes first. A batch that comes back with postings missing gets asked again for just those.

**Numbers.** The model never does maths. `api/stats.py` counts volume, recency, employers, pay and skills,
`api/brief.py` turns that into numbered facts (F1, F2…), and the writer may only quote those. Any number in
its text that is not in a fact gets one retry, then the insight is dropped or the summary rebuilt from the
facts. Insights carry the confidence of their weakest fact: under 10 postings is low, 30 or more is high,
and Adzuna's own salary estimates are always low.

**Pay.** One currency (the country's) and one period (a year). Ads quoting hourly, daily or monthly pay are
scaled to a year, figures over three times or under a third of the median are left out, and the same
employer posting the same pay ten times counts once. Adzuna's estimates are kept apart from advertised pay.

**Memory.** A LangGraph `Store` keeps each user's last country and currency. It only fills what a new
request leaves out.

## Tests

`uv run pytest`: the graph with a stubbed model and a mocked Adzuna. Clear and vague requests, both pauses,
a plan edit, broadening twice, zero postings, Adzuna down, numbers the writer made up, memory across runs,
the API stream and resume, and the pay and skill maths.

## Deploying

The API is a Docker image (`Dockerfile`) for Koyeb. It needs the keys from `.env.example`, `CORS_ORIGINS`
set to the web app's URL, and a volume at `/data` if paused runs should survive a restart. The web app is
`web/` on Vercel with `VITE_API_URL` set to the API.

## Assumptions

- Adzuna returns 50 postings a page and only the first 500 characters of each ad, so skills come from that
  part.
- Pay stays in the country's currency; no exchange rates are guessed.
- One open run per tab, and the run id lives in the URL so a refresh picks it back up.

## With more time

- Pull full descriptions for better skills, and a second jobs source to cross-check volume.
- Compare against last month's postings to show whether demand is rising.
- Postgres instead of SQLite so the API can run more than one instance.
