import asyncio
import hashlib
import json
import os
import time
from pathlib import Path

import httpx
from dotenv import load_dotenv

load_dotenv()

CACHE = Path(os.getenv("CACHE_DIR", "data/cache"))
CACHE_TTL = 24 * 3600
PAGE_SIZE = 50  # adzuna caps results_per_page here

# supported countries and the currency their salaries come back in
CURRENCY = {
    "gb": "GBP", "us": "USD", "at": "EUR", "au": "AUD", "be": "EUR", "br": "BRL", "ca": "CAD",
    "ch": "CHF", "de": "EUR", "es": "EUR", "fr": "EUR", "in": "INR", "it": "EUR", "mx": "MXN",
    "nl": "EUR", "nz": "NZD", "pl": "PLN", "sg": "SGD", "za": "ZAR",
}

client = httpx.AsyncClient(base_url="https://api.adzuna.com/v1/api/jobs", timeout=15)


class AdzunaError(Exception):
    pass


async def search(country: str, page: int = 1, **params) -> dict:
    params = {k: v for k, v in params.items() if v not in (None, "", False)}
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
                raise AdzunaError("adzuna rejected the api key")
            if r.status_code != 429 and r.status_code < 500:
                raise AdzunaError(f"adzuna returned {r.status_code}")
            error = "adzuna rate limit hit" if r.status_code == 429 else f"adzuna returned {r.status_code}"
        await asyncio.sleep(2**attempt)
    raise AdzunaError(error)
