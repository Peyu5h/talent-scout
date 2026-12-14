import { Skeleton } from "./ui";

const STEPS = [
  ["Clarify", "Up to three questions when the request is vague"],
  ["Plan", "Titles, location and dates, yours to review"],
  ["Fetch and tag", "Live Adzuna postings, tagged in parallel batches"],
  ["Brief", "Demand, pay, skills and outlook, every number cited"],
];

export function EmptyState() {
  return (
    <div className="flex min-h-full items-center justify-center px-6 py-12">
      <div className="flex w-full max-w-md flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <h2 className="text-lg font-medium">No brief yet</h2>
          <p className="text-sm text-pretty text-fg-muted">Describe the role in the chat. The brief lands here when the run finishes.</p>
        </div>
        <ol className="flex flex-col border-t border-border">
          {STEPS.map(([name, text], i) => (
            <li key={name} className="grid grid-cols-[28px_112px_1fr] items-baseline gap-2 border-b border-border py-2.5 text-sm max-sm:grid-cols-[28px_1fr]">
              <span className="font-mono text-xs text-fg-subtle tabular-nums">0{i + 1}</span>
              <span className="font-medium text-fg">{name}</span>
              <span className="text-fg-muted max-sm:col-start-2">{text}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export function BriefSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-10" aria-busy="true" aria-label={label}>
      <div className="flex flex-col gap-2.5">
        <span className="text-xs text-fg-muted">{label}</span>
        <Skeleton className="h-7 w-80 max-w-full" />
        <Skeleton className="mt-2 h-4 w-full max-w-[64ch]" />
        <Skeleton className="h-4 w-5/6 max-w-[56ch]" />
        <Skeleton className="h-4 w-2/3 max-w-[44ch]" />
      </div>
      <div className="grid grid-cols-2 gap-y-5 border-y border-border py-5 @2xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-2 pr-4 @2xl:border-l @2xl:border-border @2xl:px-5 @2xl:first:border-l-0 @2xl:first:pl-0">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid gap-10 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-5">
          <Skeleton className="h-4 w-24" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-40" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="mt-2 h-3 w-16" />
          <Skeleton className="h-5 w-40" />
          <Skeleton className="mt-2 h-3 w-20" />
          <Skeleton className="h-5 w-52" />
        </div>
      </div>
    </div>
  );
}
