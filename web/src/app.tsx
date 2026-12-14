import { useState } from "react";
import { BriefView } from "./components/brief-view";
import { Chat } from "./components/chat";
import { BriefSkeleton, EmptyState } from "./components/states";
import { Segmented } from "./components/ui";
import { cn } from "./lib/format";
import { useRun, working } from "./lib/use-run";

type View = "chat" | "brief";

export function App() {
  const { state, start, resume, reset } = useRun();
  const [view, setView] = useState<View>("chat");
  const { phase, result } = state;

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <svg viewBox="0 0 20 20" className="size-5 shrink-0 text-fg" aria-hidden>
            <rect width="20" height="20" rx="5" fill="currentColor" />
            <circle cx="10" cy="10" r="5" fill="none" stroke="white" strokeWidth="1.6" />
            <circle cx="10" cy="10" r="1.8" fill="white" />
          </svg>
          <span className="text-sm font-semibold">Talent Scout</span>
          <span className="hidden truncate text-sm text-fg-subtle md:inline">Market briefs from live job postings</span>
        </div>
        <div className="lg:hidden">
          <Segmented<View> value={view} options={[["chat", "Chat"], ["brief", "Brief"]]} onChange={setView} />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-2 px-2 pb-2">
        <main className={cn("@container min-w-0 flex-1 overflow-y-auto rounded-xl border border-border bg-surface", view === "chat" && "max-lg:hidden")}>
          {phase === "done" && result ? (
            <div className="mx-auto max-w-[1040px] px-5 py-6 lg:px-10 lg:py-9">
              <BriefView result={result} />
            </div>
          ) : phase === "running" || phase === "paused" ? (
            <div className="mx-auto max-w-[1040px] px-5 py-6 lg:px-10 lg:py-9">
              <BriefSkeleton label={phase === "paused" ? "Waiting for your answer in the chat" : working(state)} />
            </div>
          ) : (
            <EmptyState />
          )}
        </main>
        <Chat
          state={state}
          onStart={start}
          onResume={resume}
          onReset={reset}
          onShowBrief={() => setView("brief")}
          className={cn("w-full rounded-xl border border-border lg:w-[380px] lg:shrink-0", view === "brief" && "max-lg:hidden")}
        />
      </div>
    </div>
  );
}
