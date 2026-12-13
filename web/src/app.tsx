import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { BriefView } from "./components/brief-view";
import { ClarifyCard } from "./components/clarify-card";
import { PlanCard } from "./components/plan-card";
import { RequestForm } from "./components/request-form";
import { BriefSkeleton, EmptyState, ErrorState } from "./components/states";
import { Timeline } from "./components/timeline";
import { Button } from "./components/ui";
import { health } from "./lib/api";
import { cn, seconds } from "./lib/format";
import { useRun } from "./lib/use-run";

const WORKING: Record<string, string> = {
  intake: "Planning the searches",
  clarify: "Reading your answers",
  plan: "Planning the searches",
  review: "Fetching postings",
  fetch: "Fetching postings",
  broaden: "Fetching more postings",
  analyse: "Tagging postings",
  aggregate: "Writing the brief",
};

function ApiStatus() {
  const [up, setUp] = useState<boolean | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    health(controller.signal).then(setUp);
    return () => controller.abort();
  }, []);
  if (up === null) return null;
  return (
    <span className="flex items-center gap-1.5 text-xs text-fg-muted">
      <span className={cn("size-1.5 rounded-full", up ? "bg-good" : "bg-bad")} />
      {up ? "API online" : "API offline"}
    </span>
  );
}

function SideHead({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="flex h-10 shrink-0 items-center justify-between border-b border-border px-4">
      <h2 className="text-xs font-medium text-fg-muted">{title}</h2>
      {meta && <span className="font-mono text-2xs text-fg-subtle tabular-nums">{meta}</span>}
    </div>
  );
}

export function App() {
  const { state, start, resume, reset } = useRun();
  const { phase, steps, pause, result, error, run } = state;
  const last = steps.at(-1)?.at;
  const busy = phase !== "idle";

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center justify-between border-b border-border bg-surface px-4">
        <div className="flex items-center gap-2.5">
          <span className="grid size-5 place-items-center rounded-sm bg-fg font-mono text-2xs font-semibold text-accent-fg">ts</span>
          <span className="text-sm font-semibold">Talent Scout</span>
          <span className="hidden text-sm text-fg-subtle sm:inline">Market briefs from live job postings</span>
        </div>
        <div className="flex items-center gap-4">
          <ApiStatus />
          {busy && (
            <Button size="sm" onClick={reset}>
              <Plus />
              New run
            </Button>
          )}
        </div>
      </header>

      <div className="grid flex-1 lg:grid-cols-[360px_minmax(0,1fr)]">
        <aside className="flex flex-col border-border bg-surface max-lg:border-b lg:sticky lg:top-12 lg:h-[calc(100dvh-3rem)] lg:border-r">
          <SideHead title="Request" />
          {state.text ? (
            <div className="flex flex-col gap-2 p-4">
              <p className="rounded-md border border-border bg-subtle px-3 py-2 text-sm text-fg">{state.text}</p>
            </div>
          ) : (
            <RequestForm busy={phase === "running" || phase === "paused"} onSubmit={start} />
          )}
          <div className="flex min-h-0 flex-1 flex-col border-t border-border">
            <SideHead title="Run log" meta={last != null ? seconds(last) : undefined} />
            <div className="min-h-0 flex-1 overflow-y-auto">
              <Timeline steps={steps} phase={phase} />
            </div>
          </div>
        </aside>

        <main className="min-w-0 px-4 py-6 lg:px-8">
          <div className="mx-auto max-w-[1080px]">
            {phase === "idle" && <EmptyState />}
            {phase === "running" && <BriefSkeleton label={WORKING[steps.at(-1)?.node ?? ""] ?? "Reading the request"} />}
            {phase === "paused" && (
              <div className="max-w-[880px]">
                {pause?.type === "clarify" && (
                  <ClarifyCard key={`${run}-${steps.length}`} questions={pause.questions} onAnswer={resume} />
                )}
                {pause?.type === "plan" && (
                  <PlanCard key={run} plan={pause.plan} onApprove={() => resume(true)} onEdit={resume} />
                )}
              </div>
            )}
            {phase === "done" && result && <BriefView result={result} />}
            {phase === "stopped" && (
              <ErrorState
                title="The run was cut off"
                message="The connection closed before the run finished. Progress is saved after every step, so it can carry on from where it stopped."
                retryLabel="Carry on"
                onRetry={() => resume(null)}
                onReset={reset}
              />
            )}
            {phase === "error" && (
              <ErrorState
                title="Something went wrong"
                message={error ?? "unknown error"}
                retryLabel={run ? "Carry on" : "Try again"}
                onRetry={run ? () => resume(null) : state.text ? () => start(state.text, true) : undefined}
                onReset={reset}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
