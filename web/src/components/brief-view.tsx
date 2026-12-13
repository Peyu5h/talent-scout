import { CircleAlert, CircleCheck, CircleDot, Download } from "lucide-react";
import { useState } from "react";
import type { Band, Done, Fact, Outlook } from "../lib/api";
import { cn, download, money, pct, plural, slug } from "../lib/format";
import { Bars } from "./bars";
import { Facts, Insights } from "./insights";
import { type Filter, Postings } from "./postings";
import { RunNotes } from "./run-notes";
import { Button, Panel, PanelHead } from "./ui";

const OUTLOOK = {
  Favourable: { icon: CircleCheck, tone: "border-good-border bg-good-subtle text-good-text" },
  Competitive: { icon: CircleDot, tone: "border-warn-border bg-warn-subtle text-warn-text" },
  "Hard to fill": { icon: CircleAlert, tone: "border-bad-border bg-bad-subtle text-bad-text" },
};

function OutlookBadge({ outlook }: { outlook: Outlook }) {
  const { icon: Icon, tone } = OUTLOOK[outlook.label];
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-sm border px-2 text-xs font-medium", tone)}>
      <Icon className="size-3.5" />
      {outlook.label}
    </span>
  );
}

function Stat({ label, value, sub, note }: { label: string; value: string; sub: string; note?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
      <span className="flex items-center gap-1.5 text-xs text-fg-muted">
        {label}
        {note && <span className="rounded-xs border border-border-strong px-1 text-2xs text-fg-muted">{note}</span>}
      </span>
      <span className="text-lg font-semibold tracking-tight md:text-xl">{value}</span>
      <span className="truncate text-xs text-fg-subtle">{sub}</span>
    </div>
  );
}

function Mix({ counts, label }: { counts: Record<string, number>; label: string }) {
  const entries = Object.entries(counts).filter(([k]) => k !== "null" && k !== "None");
  const total = entries.reduce((n, [, v]) => n + v, 0);
  return (
    <div className="border-b border-border pt-2 last:border-b-0">
      <h3 className="px-4 text-2xs text-fg-subtle">
        {label}, {plural(total, "posting")}
      </h3>
      {total ? (
        <Bars
          track
          max={total}
          rows={entries.map(([k, v]) => ({
            label: k.charAt(0).toUpperCase() + k.slice(1),
            value: v,
            display: pct(v / total),
            title: `${k}: ${v} of ${total} postings`,
          }))}
        />
      ) : (
        <p className="px-4 pt-1 pb-3 text-sm text-fg-subtle">Not stated in the postings</p>
      )}
    </div>
  );
}

export function BriefView({ result }: { result: Done }) {
  const { brief, stats, run } = result;
  const [fact, setFact] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter | null>(null);
  const pay = stats.salary;
  const band: Band | null = pay.advertised ?? pay.estimated;
  const estimated = !pay.advertised && !!pay.estimated;
  const rec = brief.recommendation;
  const title = brief.role.charAt(0).toUpperCase() + brief.role.slice(1);

  function pick(id: string) {
    const next = fact === id ? null : id;
    setFact(next);
    if (next) document.getElementById(`fact-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function show(next: Filter | null) {
    setFilter(next);
    if (next) requestAnimationFrame(() => document.getElementById("postings")?.scrollIntoView({ behavior: "smooth" }));
  }

  // a fact without ids covers every posting, so the table shows them all
  const byFacts = (label: string, cited: Fact[]) =>
    show({ label, ids: cited.length && cited.every((f) => f.ids.length) ? [...new Set(cited.flatMap((f) => f.ids))] : null });

  const name = slug(brief.role, "in", brief.location);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">
              {title} <span className="text-fg-subtle">in {brief.location}</span>
            </h1>
            <p className="mt-0.5 text-xs text-fg-muted">
              Pay in {brief.currency} per year, {plural(stats.postings, "posting")} from Adzuna
            </p>
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => download(`${name}.md`, result.markdown, "text/markdown")}>
              <Download />
              Markdown
            </Button>
            <Button size="sm" onClick={() => download(`${name}.json`, JSON.stringify(brief, null, 2), "application/json")}>
              <Download />
              JSON
            </Button>
          </div>
        </div>
        <p className="max-w-[72ch] text-base text-pretty text-fg">{brief.summary}</p>
        <div className="flex max-w-[80ch] items-start gap-2.5 text-sm text-fg-muted">
          <span className="shrink-0">
            <OutlookBadge outlook={brief.outlook} />
          </span>
          <span className="min-w-0 pt-0.5">{brief.outlook.reason}</span>
        </div>
      </header>

      <Panel className="grid grid-cols-2 gap-px overflow-hidden bg-border md:grid-cols-4 [&>*]:bg-surface">
        <Stat
          label="Postings analysed"
          value={stats.postings.toLocaleString("en")}
          sub={`${stats.employers.distinct} employers, ${pct(stats.recency.last_7)} in the last 7 days`}
        />
        <Stat
          label="Median pay"
          note={estimated ? "estimated" : undefined}
          value={band ? money(band.median, pay.currency) : "Not enough"}
          sub={band ? `from ${plural(band.postings, estimated ? "estimate" : "advert")}` : "too few postings show pay"}
        />
        <Stat
          label="Middle 50%"
          value={band ? `${money(band.p25)} to ${money(band.p75)}` : "n/a"}
          sub={band ? `${pay.currency} per year` : "needs pay data"}
        />
        <Stat
          label="Share showing pay"
          value={pct(pay.disclosed_share)}
          sub={`${pay.disclosed} of ${stats.postings} postings`}
        />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Insights
          insights={brief.insights}
          active={fact}
          onFact={pick}
          onPostings={(i) => byFacts(`Insight ${i + 1}: ${brief.insights[i].facts.join(", ")}`, brief.facts.filter((f) => brief.insights[i].facts.includes(f.id)))}
        />

        <Panel className="self-start">
          <PanelHead title="Recommendation" />
          <dl className="flex flex-col divide-y divide-border">
            <div className="flex flex-col gap-1 px-4 py-3">
              <dt className="text-xs text-fg-muted">Post as</dt>
              <dd className="text-base font-medium">{rec.title}</dd>
            </div>
            <div className="flex flex-col gap-1 px-4 py-3">
              <dt className="text-xs text-fg-muted">Salary band</dt>
              <dd className="text-base font-medium">
                {rec.salary_low && rec.salary_high
                  ? `${money(rec.salary_low, brief.currency)} to ${money(rec.salary_high)}`
                  : "No band, too few postings show pay"}
              </dd>
              <dd className="text-xs text-fg-subtle">{rec.salary_basis}</dd>
            </div>
            <div className="flex flex-col gap-2 px-4 py-3">
              <dt className="text-xs text-fg-muted">Ask for</dt>
              <dd className="flex flex-wrap gap-1.5">
                {rec.skills.map((s) => (
                  <span key={s} className="inline-flex h-6 items-center rounded-sm border border-border-strong px-2 text-xs">
                    {s}
                  </span>
                ))}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHead title="Skills asked for" meta={`share of ${stats.with_skills} postings that list skills`} />
          {stats.skills.length ? (
            <Bars
              track
              active={filter?.label.startsWith("Skill: ") ? filter.label.slice(7) : null}
              onSelect={(skill) =>
                show(filter?.label === `Skill: ${skill}` ? null : { label: `Skill: ${skill}`, ids: stats.skills.find((s) => s.skill === skill)?.ids ?? [] })
              }
              max={stats.with_skills}
              rows={stats.skills.map((s) => ({
                label: s.skill,
                value: s.postings,
                display: pct(s.share),
                title: `${s.skill}: ${s.postings} of ${stats.with_skills} postings, click to list them`,
              }))}
            />
          ) : (
            <p className="px-4 py-6 text-sm text-fg-muted">No skills could be read from these postings.</p>
          )}
        </Panel>
        <div className="flex flex-col gap-4">
          <Panel>
            <PanelHead title="Most active employers" meta={`${stats.employers.distinct} hiring in total`} />
            <Bars
              max={stats.employers.top[0]?.postings ?? 0}
              rows={stats.employers.top.map((e) => ({
                label: e.name,
                value: e.postings,
                display: String(e.postings),
                title: `${e.name}: ${plural(e.postings, "posting")}`,
              }))}
            />
          </Panel>
          <Panel>
            <PanelHead title="Seniority and work mode" meta="share of postings that say" />
            <Mix counts={stats.levels} label="Seniority" />
            <Mix counts={stats.work_mode} label="Work mode" />
          </Panel>
        </div>
      </div>

      <Facts facts={brief.facts} active={fact} onFact={pick} onPostings={(f) => byFacts(f.id, [f])} />
      <Postings postings={result.postings} offTopic={result.off_topic} currency={brief.currency} filter={filter} onClear={() => setFilter(null)} />
      <RunNotes notes={brief.notes} run={run} />
    </div>
  );
}
