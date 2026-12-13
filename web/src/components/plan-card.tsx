import { Check, Plus, RotateCcw, X } from "lucide-react";
import { Fragment, useState } from "react";
import type { Plan } from "../lib/api";
import { Button, Input, Label, Panel, PanelHead, Segmented } from "./ui";

const DAYS = [7, 14, 30, 60, 90];

type Props = { plan: Plan; onSubmit: (answer: Partial<Plan> | true, reply: string) => void };

// the user's side of the chat, in words
function describe(edit: Partial<Plan>) {
  const parts = [
    edit.titles && `titles ${edit.titles.join(", ")}`,
    "where" in edit && `location ${edit.where ?? "whole country"}`,
    edit.max_days_old && `last ${edit.max_days_old} days`,
    edit.title_only !== undefined && (edit.title_only ? "titles only" : "titles and descriptions"),
    edit.target && `aim for ${edit.target}`,
  ];
  return `Search with ${parts.filter(Boolean).join(", ")}`;
}

export function PlanCard({ plan, onSubmit }: Props) {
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
      <PanelHead title="Review the search plan" meta="nothing fetched yet">
        {changed && (
          <Button variant="ghost" size="xs" onClick={() => setDraft(plan)}>
            <RotateCcw />
            Reset
          </Button>
        )}
      </PanelHead>

      <div className="flex flex-col gap-4 p-3">
        <div className="flex flex-col gap-1.5">
          <Label>Job titles</Label>
          {draft.titles.map((t, i) => (
            <div key={i} className="flex gap-1.5">
              <Input value={t} maxLength={60} onChange={(e) => setTitle(i, e.target.value)} aria-label={`Title ${i + 1}`} className="flex-1" />
              <Button
                variant="ghost"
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

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="where">Location</Label>
          <div className="flex items-center gap-1.5">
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
            className="w-24 self-start tabular-nums"
          />
        </div>
      </div>

      <footer className="flex justify-end border-t border-border px-3 py-2.5">
        <Button
          variant="primary"
          size="md"
          disabled={changed && !titles.length}
          onClick={() => (changed ? onSubmit(edit, describe(edit)) : onSubmit(true, "Approved the plan"))}
        >
          <Check />
          {changed ? "Search with changes" : "Approve plan"}
        </Button>
      </footer>
    </Panel>
  );
}

export function PlanSummary({ plan }: { plan: Plan }) {
  const rows = [
    ["Titles", plan.titles.join(", ")],
    ["Location", `${plan.where ?? "Whole country"}, ${plan.country.toUpperCase()}`],
    ["Posted", `last ${plan.max_days_old} days`],
    ["Match on", plan.title_only ? "titles only" : "titles and descriptions"],
    ["Aim for", `${plan.target} postings`],
  ];
  return (
    <Panel>
      <PanelHead title="Search plan" />
      <dl className="grid grid-cols-[76px_1fr] gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
        {rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt className="text-fg-muted">{k}</dt>
            <dd className="min-w-0 text-fg">{v}</dd>
          </Fragment>
        ))}
      </dl>
    </Panel>
  );
}
