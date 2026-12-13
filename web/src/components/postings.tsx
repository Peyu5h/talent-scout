import { ArrowDown, ExternalLink, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { Posting } from "../lib/api";
import { age, cn } from "../lib/format";
import { Button, Panel, PanelHead } from "./ui";

export type Filter = { label: string; ids: string[] | null };

type Sort = "fetched" | "pay" | "posted";

type Props = { postings: Posting[]; offTopic: string[]; currency: string; filter: Filter | null; onClear: () => void };

function amount(v: number) {
  return new Intl.NumberFormat("en", { maximumFractionDigits: v < 100 ? 2 : 0 }).format(v);
}

function midpoint(p: Posting) {
  const pay = [p.salary_min, p.salary_max].filter((v): v is number => !!v);
  return pay.length ? pay.reduce((a, b) => a + b, 0) / pay.length : null;
}

function Pay({ p }: { p: Posting }) {
  const lo = p.salary_min || p.salary_max;
  const hi = p.salary_max || p.salary_min;
  if (!lo || !hi) return <span className="text-fg-subtle">not shown</span>;
  return (
    <span className="inline-flex items-baseline gap-1.5">
      <span className={p.salary_predicted ? "text-fg-muted" : "text-fg"}>
        {lo === hi ? amount(lo) : `${amount(lo)} to ${amount(hi)}`}
      </span>
      {p.salary_predicted && (
        <span
          className="rounded-xs border border-border-strong px-1 font-sans text-2xs text-fg-muted"
          title="Adzuna's estimate, the posting does not show pay"
        >
          est.
        </span>
      )}
    </span>
  );
}

function SortHead({ label, value, sort, onSort, className }: { label: string; value: Sort; sort: Sort; onSort: (s: Sort) => void; className?: string }) {
  const on = sort === value;
  return (
    <th className={cn("px-3 py-2 font-medium", className)} aria-sort={on ? "descending" : "none"}>
      <button
        type="button"
        onClick={() => onSort(on ? "fetched" : value)}
        className={cn("inline-flex items-center gap-1 transition-colors hover:text-fg", on && "text-fg")}
      >
        {label}
        <ArrowDown className={cn("size-3", on ? "opacity-100" : "opacity-0")} />
      </button>
    </th>
  );
}

export function Postings({ postings, offTopic, currency, filter, onClear }: Props) {
  const [sort, setSort] = useState<Sort>("fetched");
  const off = useMemo(() => new Set(offTopic), [offTopic]);

  const rows = useMemo(() => {
    const keep = filter?.ids ? new Set(filter.ids) : null;
    // off topic postings sit at the bottom, they are not in the numbers
    const list = (keep ? postings.filter((p) => keep.has(p.id)) : [...postings]).sort((a, b) => +off.has(a.id) - +off.has(b.id));
    if (sort === "pay") list.sort((a, b) => (midpoint(b) ?? -1) - (midpoint(a) ?? -1));
    if (sort === "posted") list.sort((a, b) => Date.parse(b.created ?? "0") - Date.parse(a.created ?? "0"));
    return list;
  }, [postings, filter, sort, off]);

  return (
    <Panel id="postings" className="scroll-mt-16">
      <PanelHead
        title="Postings"
        meta={filter ? `${rows.length} of ${postings.length}` : `${postings.length} fetched${off.size ? `, ${off.size} off topic and left out of the numbers` : ""}`}
      >
        {filter && (
          <span className="flex items-center gap-1.5">
            <span className="inline-flex h-6 items-center gap-1 rounded-sm border border-border-strong bg-subtle pr-0.5 pl-2 text-xs">
              {filter.label}
              <button
                type="button"
                onClick={onClear}
                aria-label="Clear filter"
                className="grid size-5 place-items-center rounded-xs text-fg-muted hover:bg-hover hover:text-fg"
              >
                <X className="size-3" />
              </button>
            </span>
            <Button variant="ghost" size="xs" onClick={onClear} className="max-sm:hidden">
              Show all
            </Button>
          </span>
        )}
      </PanelHead>
      <div className="max-h-[560px] overflow-auto">
        <table className="w-full table-fixed border-collapse text-left text-sm">
          <thead className="sticky top-0 z-[1] bg-surface text-xs text-fg-muted shadow-[inset_0_-1px_0_var(--color-border)]">
            <tr>
              <th className="py-2 pr-3 pl-4 font-medium">Role</th>
              <SortHead label={`Pay, ${currency}`} value="pay" sort={sort} onSort={setSort} className="w-[116px] text-right sm:w-[210px]" />
              <SortHead label="Posted" value="posted" sort={sort} onSort={setSort} className="hidden w-[96px] text-right sm:table-cell" />
              <th className="hidden w-10 py-2 pr-4 sm:table-cell" aria-label="Link" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((p) => (
              <tr key={p.id} className={cn("group transition-colors hover:bg-subtle", off.has(p.id) && "text-fg-subtle")}>
                <td className="py-2 pr-3 pl-4">
                  <a
                    href={p.url ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn("block truncate font-medium underline-offset-2 hover:underline", off.has(p.id) ? "text-fg-muted" : "text-fg")}
                  >
                    {p.title}
                  </a>
                  <span className="flex items-center gap-1.5 truncate text-xs text-fg-muted">
                    <span className="truncate">{[p.company, p.location].filter(Boolean).join(" · ") || "Unknown employer"}</span>
                    <span className="shrink-0 sm:hidden">{age(p.created)}</span>
                    {off.has(p.id) && (
                      <span className="shrink-0 rounded-xs border border-border-strong px-1 text-2xs" title="Tagged as a different job, left out of the numbers">
                        off topic
                      </span>
                    )}
                  </span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums sm:whitespace-nowrap">
                  <Pay p={p} />
                </td>
                <td
                  className="hidden px-3 py-2 text-right text-xs whitespace-nowrap text-fg-muted tabular-nums sm:table-cell"
                  title={p.created ? new Date(p.created).toLocaleDateString("en-GB", { dateStyle: "medium" }) : undefined}
                >
                  {age(p.created)}
                </td>
                <td className="hidden py-2 pr-4 text-right sm:table-cell">
                  {p.url && (
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${p.title} on Adzuna`}
                      className="inline-grid size-6 place-items-center rounded-sm text-fg-subtle transition-colors hover:bg-hover hover:text-fg"
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="px-4 py-6 text-sm text-fg-muted">No postings match this filter.</p>}
      </div>
      <footer className="border-t border-border px-4 py-2 text-2xs text-fg-subtle">
        Jobs by{" "}
        <a href="https://www.adzuna.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-fg">
          Adzuna
        </a>
        . Each title opens the original ad, pay marked est. is Adzuna's own estimate.
      </footer>
    </Panel>
  );
}
