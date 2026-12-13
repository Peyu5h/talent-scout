import math
import re
from collections import Counter
from datetime import datetime, timezone
from statistics import median, quantiles

from api.models import Posting, Tag

# pay quoted per hour, day, week or month, scaled to a year
PER_YEAR = {"month": 12, "week": 52, "day": 260, "hour": 2080}

LEVELS = [
    ("lead", r"\b(lead|principal|staff|head|director|chief|vp)\b"),
    ("senior", r"\b(senior|sr)\b"),
    ("junior", r"\b(junior|jr|graduate|grad|entry|intern|trainee|apprentice)\b"),
]

COMPANY_NOISE = r"\b(inc|llc|ltd|limited|corp|corporation|plc|gmbh|pvt|private|llp)\b|[.,]"

SKILLS = {
    "PostgreSQL": ["postgres", "postgre", "psql", "postgre sql"],
    "Microsoft SQL Server": ["sql server", "mssql", "ms sql", "ms sql server"],
    "MySQL": [],
    "MongoDB": ["mongo"],
    "JavaScript": ["js", "ecmascript"],
    "TypeScript": ["ts"],
    "Node.js": ["node", "nodejs"],
    "React": ["reactjs", "react.js"],
    "Vue": ["vuejs", "vue.js"],
    "Angular": ["angularjs"],
    "Next.js": ["nextjs"],
    "Python": ["python3"],
    "Go": ["golang"],
    "C#": ["csharp", "c sharp"],
    ".NET": ["dotnet", ".net core", ".net framework"],
    "AWS": ["amazon web services"],
    "Google Cloud": ["gcp", "google cloud platform"],
    "Azure": ["microsoft azure", "ms azure"],
    "Kubernetes": ["k8s"],
    "CI/CD": ["continuous integration", "continuous delivery"],
    "REST APIs": ["rest", "rest api", "restful", "restful api", "restful apis"],
    "Spark": ["apache spark"],
    "Kafka": ["apache kafka"],
    "Airflow": ["apache airflow"],
    "Hadoop": ["apache hadoop"],
    "dbt": ["data build tool", "dbt core", "dbt cloud"],
    "BigQuery": ["google bigquery", "big query"],
    "Redshift": ["amazon redshift", "aws redshift"],
    "Power BI": ["microsoft power bi"],
    "Excel": ["ms excel", "microsoft excel"],
    "scikit-learn": ["sklearn"],
    "PyTorch": ["torch"],
    "Machine Learning": ["ml"],
    "NLP": ["natural language processing"],
    "AI": ["artificial intelligence"],
    "BLS": ["basic life support"],
    "ACLS": ["advanced cardiac life support"],
}


# too broad to tell candidates apart
GENERIC = {"cloud", "api", "apis", "software", "engineering", "development", "programming", "coding", "technology", "it", "degree"}


def skill_key(name: str) -> str:
    key = re.sub(r"[^a-z0-9+#]", "", name.lower())
    return key.removesuffix("skills").removesuffix("skill") or key


ALIAS = {skill_key(v): name for name, variants in SKILLS.items() for v in [name, *variants]}


def canonical(name: str) -> str:
    name = " ".join(name.split())
    return ALIAS.get(skill_key(name)) or (name[:1].upper() + name[1:] if name.islower() else name)


def confidence(n: int, estimate_only: bool = False) -> str:
    if estimate_only or n < 10:
        return "low"
    return "high" if n >= 30 else "medium"


def level(title: str) -> str:
    return next((name for name, rx in LEVELS if re.search(rx, title, re.I)), "mid")


def midpoint(p: Posting) -> float | None:
    pay = [x for x in (p.salary_min, p.salary_max) if x]
    return sum(pay) / len(pay) if pay else None


def band(postings: list[Posting], periods: dict[str, str] | None = None) -> dict | None:
    raw = [(p.id, midpoint(p)) for p in postings]
    raw = [(i, m) for i, m in raw if m]
    if not raw:
        return None

    # the upper quartile says what a year looks like even when many ads quote hourly or monthly pay; if even that is tiny the ads are hourly
    mids = [m for _, m in raw]
    typical = quantiles(mids, n=4, method="inclusive")[2] if len(mids) > 1 else mids[0]
    typical *= PER_YEAR["hour"] if typical < 500 else 1
    yearly, rescaled = [], Counter()
    for i, m in raw:
        # 8x under the norm cannot be a yearly salary: take the period the ad states, else the one that lands closest
        if m < typical / 8:
            period = (periods or {}).get(i)
            if period not in PER_YEAR:
                period = min(PER_YEAR, key=lambda k: abs(math.log(m * PER_YEAR[k] / typical)))
            m *= PER_YEAR[period]
            rescaled[period] += 1
        yearly.append((i, m))

    # under a third or over three times the median is a typo or a different job
    mid = median(m for _, m in yearly)
    kept = [(i, m) for i, m in yearly if mid / 3 <= m <= mid * 3]
    values = sorted(m for _, m in kept)
    p25, p75 = values[0], values[-1]
    if len(values) > 1:
        p25, _, p75 = quantiles(values, n=4, method="inclusive")
    return {
        "postings": len(values),
        "median": round(median(values)),
        "p25": round(p25),
        "p75": round(p75),
        "rescaled": dict(rescaled),
        "dropped": [i for i, m in yearly if not mid / 3 <= m <= mid * 3],
        "ids": [i for i, _ in kept],
    }


def salary(postings: list[Posting], currency: str, periods: dict[str, str] | None = None) -> dict:
    # adzuna fills gaps with its own model; those are kept apart from what employers wrote
    shown = [p for p in postings if midpoint(p) and not p.salary_predicted]
    estimated = [p for p in postings if midpoint(p) and p.salary_predicted]
    # one employer posting the same job at the same pay ten times is one data point
    distinct = list({((p.company or p.id).lower(), round(midpoint(p))): p for p in shown}.values())
    return {
        "currency": currency,
        "period": "year",
        "disclosed": len(shown),
        "disclosed_share": round(len(shown) / len(postings), 2) if postings else 0,
        "disclosed_ids": [p.id for p in shown],
        "advertised": band(distinct, periods),
        "estimated": band(estimated),
    }


def recency(postings: list[Posting], now: datetime | None = None) -> dict:
    now = now or datetime.now(timezone.utc)
    ages = [(now - datetime.fromisoformat(p.created)).total_seconds() / 86400 for p in postings if p.created]
    share = lambda days: round(sum(a <= days for a in ages) / len(ages), 2) if ages else 0
    return {
        "dated": len(ages),
        "last_7": share(7),
        "last_14": share(14),
        "last_30": share(30),
        "median_age_days": round(median(ages), 1) if ages else None,
    }


def employers(postings: list[Posting], top: int = 5) -> dict:
    names, counts = {}, Counter()
    for p in postings:
        if not p.company:
            continue
        key = " ".join(re.sub(COMPANY_NOISE, " ", p.company.lower()).split())
        names.setdefault(key, p.company.strip())
        counts[key] += 1
    return {
        "distinct": len(counts),
        "top": [{"name": names[k], "postings": n} for k, n in counts.most_common(top)],
    }


def skills(tagged: dict[str, list[str]], top: int = 15) -> list[dict]:
    # tagged maps posting id to the skills found in it, each skill counts once per posting
    counts, ids = Counter(), {}
    for pid, found in tagged.items():
        unique = {}
        for s in filter(skill_key, found):
            unique.setdefault(skill_key(canonical(s)), canonical(s))
        for key, name in unique.items():
            ids.setdefault(key, (name, []))[1].append(pid)
            counts[key] += 1
    return [
        {"skill": ids[k][0], "postings": n, "share": round(n / len(tagged), 2), "ids": ids[k][1]}
        for k, n in counts.most_common(top)
    ]


def summarize(postings: list[Posting], tags: dict[str, Tag], currency: str, focus: str | None = None, now: datetime | None = None) -> dict:
    tagged = [tags[p.id] for p in postings if p.id in tags]
    # the model reads years of experience and roman numerals, the title regex is the backup
    seniority = {p.id: (tags[p.id].seniority if p.id in tags else None) or level(p.title) for p in postings}
    periods = {t.id: t.pay_period for t in tagged if t.pay_period}
    out = {
        "postings": len(postings),
        "tagged": len(tagged),
        "levels": dict(Counter(seniority.values()).most_common()),
        "work_mode": dict(Counter(t.work_mode for t in tagged if t.work_mode).most_common()),
        "recency": recency(postings, now),
        "employers": employers(postings),
        "salary": salary(postings, currency, periods),
        # adzuna cuts descriptions at 500 characters, so shares are out of the postings that list any skill
        "with_skills": sum(bool(t.skills) for t in tagged),
        "skills": skills({t.id: t.skills for t in tagged if t.skills}),
    }
    if focus:
        # pay for the level that was asked for, when the request named one
        same = [p for p in postings if seniority[p.id] == focus]
        out["focus"] = {"level": focus, "postings": len(same), "salary": salary(same, currency, periods)}
    return out
