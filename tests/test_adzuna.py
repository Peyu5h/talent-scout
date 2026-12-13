import asyncio

import httpx
import pytest

from api.tools import AdzunaError, search, search_jobs

from tests.conftest import FIXTURE


def test_rate_limit_then_success(adzuna):
    replies = iter([httpx.Response(429), httpx.Response(200, json=FIXTURE)])
    calls = adzuna(lambda req: next(replies))
    data = asyncio.run(search("us", title_only="data engineer"))
    assert len(calls) == 2 and data["count"] == 8


def test_timeout_then_success(adzuna):
    def handler(req):
        if len(calls) == 1:
            raise httpx.ConnectTimeout("slow")
        return httpx.Response(200, json=FIXTURE)
    calls = adzuna(handler)
    assert asyncio.run(search("us", title_only="data engineer"))["count"] == 8


def test_bad_key_is_not_retried(adzuna):
    calls = adzuna(lambda req: httpx.Response(410))
    with pytest.raises(AdzunaError, match="rejected the api key"):
        asyncio.run(search("us", title_only="data engineer"))
    assert len(calls) == 1


def test_gives_up_after_three_tries(adzuna):
    calls = adzuna(lambda req: httpx.Response(503))
    with pytest.raises(AdzunaError):
        asyncio.run(search("us", title_only="data engineer"))
    assert len(calls) == 3


def test_cache_skips_the_second_call_and_ignores_case(adzuna):
    calls = adzuna(lambda req: httpx.Response(200, json=FIXTURE))
    asyncio.run(search("us", title_only="data engineer", where="Austin"))
    asyncio.run(search("us", title_only="Data Engineer", where="austin"))
    assert len(calls) == 1


def test_tool_reports_errors_as_text(adzuna):
    adzuna(lambda req: httpx.Response(429))
    call = {"name": "search_jobs", "id": "1", "type": "tool_call", "args": {"title": "data engineer", "country": "us"}}
    msg = asyncio.run(search_jobs.ainvoke(call))
    assert msg.content.startswith("error:") and not msg.artifact
    msg = asyncio.run(search_jobs.ainvoke(call | {"args": {"title": "x", "country": "jp"}}))
    assert "does not cover" in msg.content


def test_no_app_id_in_the_fixture():
    assert "utm_source" not in str(FIXTURE) and "adref" not in str(FIXTURE)
