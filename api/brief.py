import re

from api.llm import structured
from api.models import Brief, Draft, Fact, Insight, Outlook, Recommendation, RunNotes
from api.prompts import WRITE
from api.stats import confidence

RANK = {"low": 0, "medium": 1, "high": 2}
NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
MIN_PAY = 5  # postings needed before a pay band is worth recommending


def pct(x: float) -> str:
    return f"{round(x * 100)}%"


def money(x: int, currency: str) -> str:
    return f"{currency} {x:,}"


def facts(stats: dict, total: int, area: str) -> list[Fact]:
    out = []

    def add(text, n, conf=None, ids=()):
        out.append(Fact(id=f"F{len(out) + 1}", text=text, postings=n, confidence=conf or confidence(n), ids=list(ids)))

    def pay_line(b, cur):
        return f"median {money(b['median'], cur)}, middle half {money(b['p25'], cur)} to {money(b['p75'], cur)} a year"

    n, pay = stats["postings"], stats["salary"]
    cur = pay["currency"]
    add(f"{n} postings analysed from searches in {area}; the largest single search matched {total:,} ads on Adzuna", n)
    r = stats["recency"]
    if r["dated"]:
        add(f"{pct(r['last_7'])} were posted in the last 7 days and {pct(r['last_30'])} in the last 30, median age {r['median_age_days']} days", r["dated"])
    if e := stats["employers"]["top"]:
        add(f"{stats['employers']['distinct']} different employers; most active: " + ", ".join(f"{x['name']} ({x['postings']})" for x in e), n)
    if stats["levels"]:
        add("seniority mix: " + ", ".join(f"{k} {v}" for k, v in stats["levels"].items()), n)
    if wm := stats["work_mode"]:
        add(f"work mode, where {sum(wm.values())} postings state it: " + ", ".join(f"{k} {v}" for k, v in wm.items()), sum(wm.values()))
    add(f"{pay['disclosed']} of {n} postings ({pct(pay['disclosed_share'])}) advertise pay", n, ids=pay.get("disclosed_ids", []))
    if b := pay["advertised"]:
        add(f"advertised pay across {b['postings']} distinct ads, repeats at the same pay counted once: {pay_line(b, cur)}", b["postings"], ids=b["ids"])
    if b := pay["estimated"]:
        add(f"Adzuna's own estimates for {b['postings']} postings that do not advertise pay: {pay_line(b, cur)}", b["postings"], "low", b["ids"])
    if f := stats.get("focus"):
        for kind, b in (("advertised pay", f["salary"]["advertised"]), ("Adzuna estimates", f["salary"]["estimated"])):
            if b:
                add(f"{f['level']} postings only, {kind} across {b['postings']}: {pay_line(b, cur)}", b["postings"], "low" if "estimates" in kind else None, b["ids"])
    if sk := stats["skills"]:
        k = stats["with_skills"]
        add(f"skills asked for, out of {k} postings that list any: " + ", ".join(f"{s['skill']} {s['postings']} ({pct(s['share'])})" for s in sk[:12]), k)
    return out


def pay_band(stats: dict) -> tuple[int | None, int | None, str]:
    # what employers advertise beats adzuna's estimates, and the asked level beats all levels
    focus, pay = stats.get("focus"), stats["salary"]
    lvl = focus["level"] if focus else ""
    options = [
        (focus and focus["salary"]["advertised"], f"advertised pay for {lvl} postings"),
        (pay["advertised"], "advertised pay"),
        (focus and focus["salary"]["estimated"], f"Adzuna estimates for {lvl} postings"),
        (pay["estimated"], "Adzuna estimates"),
    ]
    for b, label in options:
        if b and b["postings"] >= MIN_PAY:
            return b["p25"], b["p75"], f"middle half of {label}, {b['postings']} postings"
    return None, None, "too few postings show pay to suggest a band"


def unref(text: str) -> str:
    # fact ids belong in the facts field, not in prose a hiring manager reads
    return re.sub(r"\s*\((?:F\d+[,;\s]*(?:and\s*)?)+\)", "", text).strip()


def numbers(text: str) -> set[float]:
    text = re.sub(r"\bF\d+\b", "", text)  # fact ids are not claims
    return {float(x.replace(",", "")) for x in NUMBER.findall(text)}


def untraced(draft: Draft, known: set[float]) -> set[float]:
    return set().union(*(numbers(t) - known for t in [draft.summary, *(i.finding for i in draft.insights)]))


def fallback_summary(stats: dict, role: str, place: str) -> str:
    n, adv = stats["postings"], stats["salary"]["advertised"]
    text = f"{n} live postings for {role} in {place} were analysed."
    if adv:
        text += f" Advertised pay has a median of {money(adv['median'], stats['salary']['currency'])} a year across {adv['postings']} postings."
    return text


async def compose(stats: dict, total: int, role: str, place: str, area: str, seniority: str | None, notes: RunNotes) -> Brief:
    fs = facts(stats, total, area)
    by_id = {f.id: f for f in fs}
    low, high, basis = pay_band(stats)
    top_skills = [s["skill"] for s in stats["skills"]]
    base = dict(role=role, location=place, currency=stats["salary"]["currency"], facts=fs, notes=notes)

    if not stats["postings"]:
        return Brief(
            **base,
            summary=f"No live postings for {role} in {place} turned up, even after widening the search. Treat this as a rare role here and widen the location or the title.",
            insights=[],
            recommendation=Recommendation(title=role, salary_low=None, salary_high=None, salary_basis=basis, skills=[]),
            outlook=Outlook(label="Hard to fill", reason="no live postings to compare against, so the talent pool here is likely thin"),
        )

    known = set().union(*(numbers(f.text) for f in fs), numbers(f"{role} {place} {area}"))
    prompt = (
        f"Role: {role}\nSeniority asked for: {seniority or 'not given'}\nPlace: {place}\nPay currency: {base['currency']}\n\nFacts:\n"
        + "\n".join(f"{f.id}: {f.text} ({f.postings} postings, {f.confidence} confidence)" for f in fs)
    )
    messages = [("system", WRITE), ("human", prompt)]
    try:
        draft = await structured(Draft).ainvoke(messages)
    except Exception as e:
        notes.decisions.append(f"writer model failed ({e.__class__.__name__}), brief built from the facts alone")
        draft = Draft(
            summary=fallback_summary(stats, role, place),
            insights=[{"finding": f.text, "facts": [f.id]} for f in fs[:5]],
            title=role,
            skills=top_skills[:6],
            outlook=Outlook(label="Competitive", reason="writer model unavailable, middle label used; read the facts"),
        )
    # one retry when the draft quotes numbers the facts do not hold, the checks below drop what is still wrong
    if bad := untraced(draft, known):
        messages += [("ai", draft.model_dump_json()), ("human", f"These numbers are not in the facts: {', '.join(f'{x:g}' for x in sorted(bad))}. Rewrite using only numbers the facts give.")]
        try:
            draft = await structured(Draft).ainvoke(messages)
        except Exception:
            pass

    insights = []
    for i in draft.insights:
        cited = [by_id[x] for x in dict.fromkeys(i.facts) if x in by_id]
        if not cited or numbers(i.finding) - known:
            notes.decisions.append(f"dropped an insight that could not be traced to the facts: {i.finding}")
            continue
        weakest = min(cited, key=lambda f: (RANK[f.confidence], f.postings))
        insights.append(Insight(finding=unref(i.finding), confidence=weakest.confidence, postings=min(f.postings for f in cited), facts=[f.id for f in cited]))

    summary = unref(draft.summary)
    if numbers(summary) - known:
        notes.decisions.append("summary quoted numbers the facts do not hold, replaced with one built from the facts")
        summary = fallback_summary(stats, role, place)

    # recommended skills must be ones the postings actually asked for
    asked = {s.lower(): s for s in top_skills}
    skills = [asked[s.lower()] for s in draft.skills if s.lower() in asked] or top_skills[:6]
    return Brief(
        **base,
        summary=summary,
        insights=insights,
        recommendation=Recommendation(title=draft.title or role, salary_low=low, salary_high=high, salary_basis=basis, skills=skills[:8]),
        outlook=Outlook(label=draft.outlook.label, reason=unref(draft.outlook.reason)),
    )


def assumptions(stats: dict, asked_currency: str | None) -> list[str]:
    pay, cur = stats["salary"], stats["salary"]["currency"]
    out = [f"pay in {cur} per year, the currency Adzuna reports for this country"]
    if asked_currency and asked_currency.upper() != cur:
        out.append(f"{asked_currency.upper()} was asked for, figures stay in {cur} rather than use a guessed exchange rate")
    for b in (pay["advertised"], pay["estimated"]):
        if b and b["rescaled"]:
            quoted = ", ".join(f"{v} {'posting' if v == 1 else 'postings'} quoting pay per {k}" for k, v in b["rescaled"].items())
            out.append(f"{quoted}, scaled to a year at 2,080 hours, 260 days, 52 weeks or 12 months")
        if b and b["dropped"]:
            out.append(f"{len(b['dropped'])} pay figures left out as outliers, under a third or over three times the median")
    out.append("skills come from the first 500 characters of each posting, the most Adzuna returns")
    return out


def markdown(b: Brief) -> str:
    r = b.recommendation
    band = f"{money(r.salary_low, b.currency)} to {money(r.salary_high, b.currency)} a year ({r.salary_basis})" if r.salary_low else r.salary_basis
    lines = [
        f"# {b.role.capitalize()} in {b.location}",
        "",
        f"{b.notes.postings_analysed} postings analysed · pay in {b.currency} per year",
        "",
        "## Summary",
        "",
        b.summary,
        "",
        "## Insights",
        "",
        *([f"- {i.finding} _{i.confidence} confidence, {i.postings} postings, {', '.join(i.facts)}_" for i in b.insights] or ["- too few postings for findings"]),
        "",
        "## Recommendation",
        "",
        f"- **Title:** {r.title}",
        f"- **Salary band:** {band}",
        f"- **Skills:** {', '.join(r.skills) or 'not enough skill data'}",
        "",
        "## Hiring outlook",
        "",
        f"**{b.outlook.label}**: {b.outlook.reason}",
        "",
        "## Facts",
        "",
        *[f"- **{f.id}** {f.text} _{f.confidence}, {f.postings} postings_" for f in b.facts],
        "",
        "## Run notes",
        "",
        f"- Postings fetched: {b.notes.postings_fetched}, analysed: {b.notes.postings_analysed}",
    ]
    if b.notes.questions:
        lines += ["", "**Questions asked**", "", *[f"- {x['q']} → {x['a'] or '(no answer)'}" for x in b.notes.questions]]
    lines += ["", "**Searches**", "", *[f"- {s}" for s in b.notes.searches]]
    lines += ["", "**Assumptions**", "", *[f"- {a}" for a in b.notes.assumptions]]
    lines += ["", "**Decisions**", "", *[f"- {d}" for d in b.notes.decisions]]
    return "\n".join(lines) + "\n"
