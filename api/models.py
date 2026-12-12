from pydantic import BaseModel


class Posting(BaseModel):
    id: str
    title: str
    company: str | None = None
    location: str | None = None
    area: list[str] = []
    created: str | None = None
    salary_min: float | None = None
    salary_max: float | None = None
    salary_predicted: bool = False
    contract: str | None = None
    url: str | None = None
    snippet: str = ""

    @classmethod
    def from_adzuna(cls, raw: dict) -> "Posting":
        loc = raw.get("location") or {}
        return cls(
            id=str(raw["id"]),
            title=" ".join((raw.get("title") or "").split()),
            company=(raw.get("company") or {}).get("display_name"),
            location=loc.get("display_name"),
            area=loc.get("area") or [],
            created=raw.get("created"),
            salary_min=raw.get("salary_min"),
            salary_max=raw.get("salary_max"),
            # adzuna sends "1"/"0" strings here
            salary_predicted=str(raw.get("salary_is_predicted")) == "1",
            contract=raw.get("contract_time") or raw.get("contract_type"),
            url=raw.get("redirect_url"),
            snippet=raw.get("description") or "",
        )
