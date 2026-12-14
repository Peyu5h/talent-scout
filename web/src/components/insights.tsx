import type { Fact, Insight } from "../lib/api";
import { cn, plural } from "../lib/format";
import { ConfidenceTag, FactId, Section } from "./ui";

type Props = { insights: Insight[]; active: string | null; onFact: (id: string) => void; onPostings: (i: number) => void };

// the count opens the postings table filtered to what the claim rests on
function Count({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="List the postings behind this"
      className="text-xs text-fg-muted tabular-nums underline decoration-border-strong underline-offset-2 transition-colors hover:text-fg hover:decoration-fg"
    >
      {plural(n, "posting")}
    </button>
  );
}

export function Insights({ insights, active, onFact, onPostings }: Props) {
  return (
    <Section title="Insights" meta={`${insights.length} findings, each tied to the facts below`}>
      {insights.length ? (
        <ol className="divide-y divide-border">
          {insights.map((ins, i) => (
            <li key={i} className="grid grid-cols-[20px_1fr] gap-x-2 py-3.5">
              <span className="font-mono text-xs leading-5 text-fg-subtle tabular-nums">{i + 1}</span>
              <div className="flex flex-col gap-2">
                <p className="text-sm leading-5 text-pretty text-fg">{ins.finding}</p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <ConfidenceTag value={ins.confidence} />
                  <Count n={ins.postings} onClick={() => onPostings(i)} />
                  <span className="flex gap-1">
                    {ins.facts.map((f) => (
                      <FactId key={f} id={f} active={active === f} onClick={() => onFact(f)} />
                    ))}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="py-6 text-sm text-fg-muted">Too little data for findings. The facts below are what the postings show.</p>
      )}
    </Section>
  );
}

type FactsProps = { facts: Fact[]; active: string | null; onFact: (id: string) => void; onPostings: (f: Fact) => void };

export function Facts({ facts, active, onFact, onPostings }: FactsProps) {
  return (
    <Section title="Facts" meta="computed in code from the postings, the brief may only quote these">
      <ul className="divide-y divide-border">
        {facts.map((f) => (
          <li
            key={f.id}
            id={`fact-${f.id}`}
            className={cn(
              "grid scroll-mt-20 grid-cols-[36px_1fr] items-start gap-x-3 gap-y-1 py-2.5 transition-colors @2xl:grid-cols-[36px_1fr_auto]",
              // the tint reaches past the text without moving the row lines
              active === f.id && "bg-subtle shadow-[-12px_0_0_0_var(--color-subtle),12px_0_0_0_var(--color-subtle)]",
            )}
          >
            <span className="justify-self-start">
              <FactId id={f.id} active={active === f.id} onClick={() => onFact(f.id)} />
            </span>
            <p className="text-sm leading-5 text-fg">{f.text}</p>
            <div className="col-start-2 flex items-center gap-3 @2xl:col-start-auto @2xl:pt-0.5">
              <Count n={f.postings} onClick={() => onPostings(f)} />
              <span className="w-[72px]">
                <ConfidenceTag value={f.confidence} />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
