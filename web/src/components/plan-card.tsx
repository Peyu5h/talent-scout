import { Check, Plus, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import type { Plan } from "../lib/api";
import { cn } from "../lib/format";
import { Button, Input, Label, Panel, PanelHead } from "./ui";

const DAYS = [7, 14, 30, 60, 90];

type Props = { plan: Plan; onApprove: () => void; onEdit: (edit: Partial<Plan>) => void };

function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex h-8 self-start rounded-sm border border-border-strong bg-subtle p-0.5" role="radiogroup">
      {options.map(([v, label]) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={v === value}
          onClick={() => onChange(v)}
          className={cn(
            "rounded-xs px-2.5 text-sm transition-colors",
            v === value ? "bg-surface text-fg shadow-ctl ring-1 ring-border-strong" : "text-fg-muted hover:text-fg",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function PlanCard({ plan, onApprove, onEdit }: Props) {
  const [draft, setDraft] = useState(plan);
  const titles = draft.titles.map((t) => t.trim()).filter(Boolean);
  const edit: Partial<Plan> = {};
  if (titles.join("|") !== plan.titles.join("|")) edit.titles = titles;
  if ((draft.where ?? "").trim() !== (plan.where ?? "")) edit.where = draft.where?.trim() || null;
  if (draft.max_days_old !== plan.max_days_old) edit.max_days_old = draft.max_days_old;
  if (draft.target !== plan.target) edit.target = draft.target;
  if (draft.title_only !== plan.title_only) edit.title_only = draft.title_only;
  const changed = Object.keys(edit).length > 0;

  const set = (patch: Partial<Plan>) => setDraft((d) => ({ ...d, ...patch }));
  const setTitle = (i: number, value: string) => set({ titles: draft.titles.map((t, j) => (j === i ? value : t)) });

  return (
    <Panel>
      <PanelHead title="Review the search plan" meta="nothing has been fetched yet">
        {changed && (
          <Button variant="ghost" size="xs" onClick={() => setDraft(plan)}>
            <RotateCcw />
            Reset
          </Button>
        )}
      </PanelHead>

      <div className="grid gap-5 p-4 md:grid-cols-[1fr_1fr]">
        <div className="flex flex-col gap-1.5">
          <Label>Job titles</Label>
          {draft.titles.map((t, i) => (
            <div key={i} className="flex gap-1.5">
              <Input value={t} maxLength={60} onChange={(e) => setTitle(i, e.target.value)} aria-label={`Title ${i + 1}`} className="flex-1" />
              <Button
                variant="ghost"
                size="sm"
                className="w-8 px-0"
                aria-label={`Remove ${t || "title"}`}
                disabled={draft.titles.length === 1}
                onClick={() => set({ titles: draft.titles.filter((_, j) => j !== i) })}
              >
                <X />
              </Button>
            </div>
          ))}
          {draft.titles.length < 4 && (
            <Button variant="ghost" size="xs" className="self-start" onClick={() => set({ titles: [...draft.titles, ""] })}>
              <Plus />
              Add title
            </Button>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="where">Location</Label>
            <div className="flex items-center gap-2">
              <Input
                id="where"
                value={draft.where ?? ""}
                placeholder="Whole country"
                maxLength={80}
                onChange={(e) => set({ where: e.target.value })}
                className="flex-1"
              />
              <span className="flex h-8 items-center rounded-sm border border-border px-2 font-mono text-xs text-fg-muted uppercase">
                {plan.country}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Posted in the last</Label>
            <Segmented value={draft.max_days_old} options={DAYS.map((d) => [d, `${d}d`])} onChange={(v) => set({ max_days_old: v })} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Match on</Label>
            <Segmented
              value={draft.title_only ? "title" : "all"}
              options={[["title", "Titles only"], ["all", "Titles and descriptions"]]}
              onChange={(v) => set({ title_only: v === "title" })}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="target">Postings to aim for</Label>
            <Input
              id="target"
              type="number"
              min={30}
              max={300}
              step={10}
              value={draft.target}
              onChange={(e) => set({ target: Math.min(300, Math.max(30, Number(e.target.value) || 30)) })}
              className="w-28 self-start tabular-nums"
            />
          </div>
        </div>
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-border px-4 py-3">
        <span className="text-xs text-fg-subtle">
          {changed ? `${Object.keys(edit).length} change${Object.keys(edit).length > 1 ? "s" : ""} to send` : "Approve as is, or edit any field"}
        </span>
        <Button variant="primary" disabled={changed && !titles.length} onClick={() => (changed ? onEdit(edit) : onApprove())}>
          <Check />
          {changed ? "Search with changes" : "Approve plan"}
        </Button>
      </footer>
    </Panel>
  );
}
