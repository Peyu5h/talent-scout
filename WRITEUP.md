# Talent Scout: write-up

You type a hiring request like "need an engineer in Texas" and get back a market brief from live Adzuna
postings: how many jobs are open, what they pay, which skills come up, who's hiring and how hard the hire
looks. If the request is vague it asks first, and you can check the search plan before anything is fetched.
Every number in the brief comes from code, not from the model.

## Flow

```mermaid
flowchart TD
  start([request]) --> intake
  intake -->|unclear| clarify
  clarify -->|answers| intake
  intake -->|clear| plan
  plan -->|review on| review
  plan -->|review off| fetch
  review -->|approved or edited| fetch
  fetch -->|under 30 postings, max 2x| broaden
  broaden --> fetch
  fetch -->|one Send per 25 postings| analyse
  fetch -->|nothing to tag| aggregate
  analyse --> aggregate
  aggregate --> write
  write --> done([brief])
  classDef pause fill:#fff4d6,stroke:#c99a1e
  class clarify,review pause
```

The yellow nodes pause the run and wait for you.

## Architecture

- **One StateGraph** (`api/graph.py`) with a `TypedDict` state, every field commented. Nine nodes and three
  routing functions on the conditional edges: `needs_answers`, `wants_review`, `enough_postings`.
- **intake / plan.** The model turns the request into a `Request` and then a search `Plan` (titles, place,
  days back, target), both as Pydantic structured output.
- **fetch.** The Adzuna search is a LangChain `@tool` bound to the model. The model picks titles and pages,
  code keeps the scope, a 6 call budget, the dedupe and the retries.
- **analyse.** Postings go out in batches of 25 with `Send`, 4 at a time. The model only tags each one: on
  topic or not, seniority, skills, pay period.
- **aggregate / write.** All the maths is plain Python (`api/stats.py`): volume, recency, employers, median
  and middle 50% pay, skill shares. That becomes numbered facts (F1, F2...) and the writer can only quote
  those. Any number that isn't in a fact gets one retry, then that line is dropped.
- **Models.** gpt-oss-120b on Groq, with Cloudflare Workers AI (same model) as the fallback.
- **App.** FastAPI streams every node's progress over SSE to a small React page. SQLite holds the
  checkpointer and a `Store` that remembers each user's country and currency for next time.

## Human in the loop

Two pauses, both `interrupt()`:

- **clarify** asks 1 to 3 questions, only when the answer changes what gets fetched: a broad role like
  "engineer", a whole state like "Texas", or no country. A clear request skips it.
- **review** (on by default in the UI) shows the plan. You approve it or edit the titles, place, days and
  target.

The API resumes with `Command(resume=...)` on the same thread id. Checkpoints are in `AsyncSqliteSaver`, so
a paused run survives a refresh or a server restart. After 2 rounds of vague answers it stops asking,
assumes, and writes the assumption into the run notes.

## Failure modes

| what goes wrong | what happens |
| --- | --- |
| under 30 postings | broadens up to twice: descriptions too and twice the days, then the wider region or whole country. then carries on and says confidence is low |
| no postings at all | short brief that says so, outlook "Hard to fill", no made up numbers |
| 200+ postings | batches of 25 in parallel, a batch that skips postings gets asked again for just those |
| Adzuna 429, timeout or 5xx | 3 tries with backoff, responses cached for 24h. if every search fails the run still ends with a brief |
| bad or broken LLM output | strict JSON schema, Groq and Cloudflare cover for each other, if the writer fails the brief is built from the facts alone |
| writer invents a number | one retry, then that line is dropped |
| hourly, monthly or missing pay | scaled to a year, outliers dropped, repeats counted once, Adzuna's estimates kept apart and marked low confidence |

Known limit: tagging is an LLM call, so skill shares can move a few points between two runs on the same
postings. Adzuna also only gives the first ~500 characters of each description, so skills are undercounted.

## What's next

- full job descriptions, for better skill counts
- a small hand labelled set of postings to measure how good the tagging is
- a second jobs source to cross check volume
- a trend against last month, to show if demand is going up
- Postgres instead of SQLite so the API can run more than one instance

Two real runs (one clear, one vague with its questions) are in `samples/`.
