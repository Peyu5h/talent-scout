import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { Brief } from "../lib/api";
import { plural } from "../lib/format";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 @2xl:grid-cols-[140px_1fr]">
      <h3 className="text-xs font-medium text-fg-muted">{title}</h3>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function List({ items, mono }: { items: string[]; mono?: boolean }) {
  if (!items.length) return <p className="text-sm text-fg-subtle">None</p>;
  return (
    <ul className="flex flex-col gap-1">
      {items.map((s, i) => (
        <li key={i} className={mono ? "font-mono text-xs leading-5 break-words text-fg" : "text-sm text-fg"}>
          {s}
        </li>
      ))}
    </ul>
  );
}

export function RunNotes({ notes, run }: { notes: Brief["notes"]; run: string }) {
  return (
    <details className="group rounded-lg border border-border bg-surface">
      <summary className="flex h-10 list-none items-center gap-2 px-4 select-none hover:bg-hover [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 text-fg-subtle transition-transform group-open:rotate-90" />
        <span className="text-sm font-medium">Run notes</span>
        <span className="truncate text-xs text-fg-subtle">
          {plural(notes.searches.length, "search")}, {notes.postings_fetched} fetched, {notes.postings_analysed} analysed
        </span>
        <span className="ml-auto hidden font-mono text-2xs text-fg-subtle @xl:block">{run}</span>
      </summary>
      <div className="flex flex-col gap-5 border-t border-border p-4">
        <Section title="Questions asked">
          {notes.questions.length ? (
            <dl className="flex flex-col gap-2">
              {notes.questions.map((qa, i) => (
                <div key={i}>
                  <dt className="text-sm text-fg-muted">{qa.q}</dt>
                  <dd className="text-sm text-fg">{qa.a || <span className="text-fg-subtle">left blank</span>}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-fg-subtle">None, the request was clear enough</p>
          )}
        </Section>
        <Section title="Searches">
          <List items={notes.searches} mono />
        </Section>
        <Section title="Assumptions">
          <List items={notes.assumptions} />
        </Section>
        <Section title="Decisions">
          <List items={notes.decisions} mono />
        </Section>
      </div>
    </details>
  );
}
