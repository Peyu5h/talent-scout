from typing import Literal

from pydantic import BaseModel, Field

Confidence = Literal["high", "medium", "low"]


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


class Request(BaseModel):
    role: str | None = Field(description="the job in plain words without seniority, e.g. 'backend engineer'")
    location: str | None = Field(description="city or region as the user means it, null if not given")
    country: str | None = Field(description="two letter adzuna country code for the location, null if unknown")
    seniority: str | None = Field(description="junior, mid, senior, lead etc. if stated anywhere in the request")
    work_mode: Literal["remote", "hybrid", "onsite"] | None = Field(description="only if stated")
    currency: str | None = Field(description="three letter currency code if the user asked for one")
    questions: list[str] = Field(description="1 to 3 short questions when the request is too ambiguous to search, else empty")
    assumptions: list[str] = Field(description="anything you filled in yourself instead of asking")


class Plan(BaseModel):
    titles: list[str] = Field(description="2 to 4 job titles employers actually post for this role")
    where: str | None = Field(description="place to search in, null for the whole country")
    country: str
    max_days_old: int = Field(description="how far back to look, in days")
    target: int = Field(description="postings to aim for")
    title_only: bool = Field(description="true to match job titles only, which keeps results on topic")


class Tag(BaseModel):
    id: str
    relevant: bool = Field(description="false when the posting is a different job that only shares words with the role")
    seniority: Literal["junior", "mid", "senior", "lead"] | None = Field(description="from the title and text, null if nothing says")
    skills: list[str] = Field(description="up to 8 concrete skills, tools, languages or certifications the posting asks for")
    pay_period: Literal["hour", "day", "week", "month", "year"] | None = Field(description="only if the text says how pay is quoted")
    work_mode: Literal["remote", "hybrid", "onsite"] | None = Field(description="only if stated")


class Tags(BaseModel):
    postings: list[Tag]


class Insight(BaseModel):
    finding: str
    confidence: Confidence
    postings: int


class Recommendation(BaseModel):
    title: str
    salary_low: int | None
    salary_high: int | None
    skills: list[str]


class Outlook(BaseModel):
    label: Literal["Favourable", "Competitive", "Hard to fill"]
    reason: str


class RunNotes(BaseModel):
    questions: list[dict[str, str]]
    searches: list[str]
    postings_fetched: int
    postings_analysed: int
    assumptions: list[str]


class Brief(BaseModel):
    role: str
    location: str
    currency: str
    summary: str
    insights: list[Insight]
    recommendation: Recommendation
    outlook: Outlook
    notes: RunNotes
