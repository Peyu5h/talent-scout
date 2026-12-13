import asyncio
import hashlib
import json
import os
import time
from pathlib import Path
from typing import Annotated

import httpx
from dotenv import load_dotenv
from langchain_core.tools import tool

from api.models import Posting

load_dotenv()

CACHE = Path(os.getenv("CACHE_DIR", "data/cache"))
CACHE_TTL = 24 * 3600
PAGE_SIZE = 50  # adzuna caps results_per_page here
BACKOFF = 1  # seconds before the first retry, doubled each time

# supported countries and the currency their salaries come back in
CURRENCY = {
    "gb": "GBP", "us": "USD", "at": "EUR", "au": "AUD", "be": "EUR", "br": "BRL", "ca": "CAD",
    "ch": "CHF", "de": "EUR", "es": "EUR", "fr": "EUR", "in": "INR", "it": "EUR", "mx": "MXN",
    "nl": "EUR", "nz": "NZD", "pl": "PLN", "sg": "SGD", "za": "ZAR",
}

client = httpx.AsyncClient(base_url="https://api.adzuna.com/v1/api/jobs", timeout=15)


class AdzunaError(Exception):
    pass


def country_code(value: str | None) -> str | None:
    code = (value or "").lower().strip()
    code = {"uk": "gb", "usa": "us"}.get(code, code)
    return code if code in CURRENCY else None


async def search(country: str, page: int = 1, **params) -> dict:
    # adzuna ignores case, so the cache should too
    params = {k: v.lower().strip() if isinstance(v, str) else v for k, v in params.items() if v not in (None, "", False)}
    key = hashlib.sha1(json.dumps([country, page, params], sort_keys=True).encode()).hexdigest()
    cached = CACHE / f"{key}.json"
    if cached.exists() and time.time() - cached.stat().st_mtime < CACHE_TTL:
        return json.loads(cached.read_text())

    query = {
        **params,
        "app_id": os.environ["ADZUNA_APP_ID"],
        "app_key": os.environ["ADZUNA_APP_KEY"],
        "results_per_page": PAGE_SIZE,
    }
    error = ""
    for attempt in range(3):
        try:
            r = await client.get(f"/{country}/search/{page}", params=query)
        except httpx.TransportError as e:
            error = f"network error ({e.__class__.__name__})"
        else:
            if r.status_code == 200:
                CACHE.mkdir(parents=True, exist_ok=True)
                cached.write_text(r.text)
                return r.json()
            if r.status_code in (401, 403, 410):
                # a used up test plan answers the same way as a wrong key
                raise AdzunaError("adzuna refused the key, check it and the plan's call limit")
            if r.status_code != 429 and r.status_code < 500:
                raise AdzunaError(f"adzuna returned {r.status_code}")
            error = "adzuna rate limit hit" if r.status_code == 429 else f"adzuna returned {r.status_code}"
        await asyncio.sleep(BACKOFF * 2**attempt)
    raise AdzunaError(error)


@tool(response_format="content_and_artifact")
async def search_jobs(
    title: Annotated[str, "job title to look for, e.g. 'data engineer'"],
    country: Annotated[str, "two letter adzuna country code, e.g. gb, us, in"],
    where: Annotated[str | None, "city, region or postcode, leave empty for the whole country"] = None,
    page: Annotated[int, "results page, 50 postings per page"] = 1,
    max_days_old: Annotated[int, "only postings newer than this many days"] = 30,
    title_only: Annotated[bool, "true matches the title only, false also matches descriptions"] = True,
):
    """Search live job postings on Adzuna for one title and location."""
    code = country_code(country)
    if not code:
        return f"error: adzuna does not cover '{country}', use one of {', '.join(CURRENCY)}", {}

    match = {"title_only": title} if title_only else {"what": title}
    try:
        data = await search(code, page, **match, where=where, max_days_old=max_days_old)
    except AdzunaError as e:
        return f"error: {e}", {}

    postings = [Posting.from_adzuna(r) for r in data.get("results", [])]
    total = data.get("count", 0)
    summary = f"page {page}: {len(postings)} postings, {total} matching in total"
    return summary, {"total": total, "postings": postings}
