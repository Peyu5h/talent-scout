from api.graph import dedupe
from api.models import Posting
from api.stats import band, canonical, confidence, salary, skills

from tests.conftest import FIXTURE


def ad(i, low=None, high=None, predicted=False, company=None, title="data engineer"):
    return Posting(id=str(i), title=title, company=company or f"c{i}", location="austin", salary_min=low, salary_max=high, salary_predicted=predicted)


def test_hourly_monthly_and_weekly_pay_scaled_to_a_year():
    b = band([ad(1, 90000, 110000), ad(2, 100000), ad(3, 45, 55), ad(4, 8000, 9000), ad(5, 2000), ad(6, 105000)])
    assert b["rescaled"] == {"hour": 1, "month": 1, "week": 1}
    assert b["median"] == 103000


def test_stated_period_beats_the_guess():
    b = band([ad(1, 100000), ad(2, 110000), ad(3, 400)], periods={"3": "day"})
    assert b["rescaled"] == {"day": 1}


def test_outlier_dropped():
    b = band([ad(1, 90000), ad(2, 100000), ad(3, 110000), ad(4, 1_500_000)])
    assert b["dropped"] == ["4"] and b["postings"] == 3


def test_percentiles_from_the_fixture():
    posts = [Posting.from_adzuna(r) for r in FIXTURE["results"]]
    pay = salary(posts, "USD")
    # advertised midpoints: 166400, 164000, 172500, 146825
    assert pay["disclosed"] == 4 and pay["disclosed_share"] == 0.5
    assert (pay["advertised"]["median"], pay["advertised"]["p25"], pay["advertised"]["p75"]) == (165200, 159706, 167925)
    assert pay["estimated"]["postings"] == 4


def test_repeat_ads_at_the_same_pay_count_once():
    pay = salary([ad(i, 110000, company="reflexivity") for i in range(7)] + [ad(8, 90000)], "GBP")
    assert pay["disclosed"] == 8
    assert pay["advertised"]["postings"] == 2


def test_skill_aliases_count_once_per_posting():
    out = skills({"a": ["Postgres", "PostgreSQL", "k8s"], "b": ["postgresql", "Kubernetes"], "c": ["communication skills", "Communication"]})
    counts = {s["skill"]: s["postings"] for s in out}
    assert counts == {"PostgreSQL": 2, "Kubernetes": 2, "Communication skills": 1}
    assert canonical("Node.JS") == "Node.js" and canonical("golang") == "Go"


def test_dedupe_by_id_then_title_company_place():
    a = ad(1, company="ibm")
    assert len(dedupe([a, a, ad(2, company="IBM"), ad(3, company="schwab")])) == 2


def test_confidence_thresholds():
    assert [confidence(n) for n in (9, 10, 29, 30)] == ["low", "medium", "medium", "high"]
    assert confidence(200, estimate_only=True) == "low"
