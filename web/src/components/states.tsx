import { FileSearch } from "lucide-react";
import { Panel, Skeleton } from "./ui";

export function EmptyState() {
  return (
    <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 rounded-lg border border-border bg-surface px-6 text-center">
      <FileSearch className="size-5 text-fg-subtle" strokeWidth={1.5} />
      <div className="flex max-w-sm flex-col gap-1">
        <h2 className="text-base font-medium">No brief yet</h2>
        <p className="text-sm text-fg-muted">
          It lands here when a run finishes: a summary, findings with their confidence, the title, pay band and skills
          to post with, and a hiring outlook. Every number links back to the postings behind it.
        </p>
      </div>
      <ol className="mt-2 grid w-full max-w-lg grid-cols-1 gap-px overflow-hidden rounded-md border border-border bg-border text-left @xl:grid-cols-4">
        {["Clarify", "Plan", "Fetch and tag", "Brief"].map((s, i) => (
          <li key={s} className="flex items-center gap-2 bg-surface px-3 py-2 text-xs text-fg-muted">
            <span className="font-mono text-fg-subtle">{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function BriefSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label={label}>
      <div className="flex flex-col gap-2">
        <span className="text-xs text-fg-muted">{label}</span>
        <Skeleton className="h-7 w-72" />
        <Skeleton className="mt-1 h-4 w-full max-w-[60ch]" />
        <Skeleton className="h-4 w-5/6 max-w-[52ch]" />
      </div>
      <Panel className="grid grid-cols-2 gap-px overflow-hidden bg-border @2xl:grid-cols-4 [&>*]:bg-surface">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2 px-4 py-3">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </Panel>
      <div className="grid gap-4 @3xl:grid-cols-[3fr_2fr]">
        <Panel className="flex flex-col gap-4 p-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-40" />
            </div>
          ))}
        </Panel>
        <Panel className="flex flex-col gap-3 p-4">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-2 h-3 w-20" />
          <Skeleton className="h-5 w-52" />
        </Panel>
      </div>
    </div>
  );
}
