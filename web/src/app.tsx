import { Plus } from "lucide-react";
import { useState } from "react";
import { BriefView } from "./components/brief-view";
import { Chat } from "./components/chat";
import { BriefSkeleton, EmptyState } from "./components/states";
import { Button, Segmented } from "./components/ui";
import { cn } from "./lib/format";
import { useRun, working } from "./lib/use-run";

type View = "chat" | "brief";

export function App() {
  const { state, start, resume, reset } = useRun();
  const [view, setView] = useState<View>("chat");
  const { phase, result } = state;

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-5 shrink-0 place-items-center rounded-sm bg-fg font-mono text-2xs font-semibold text-accent-fg">ts</span>
          <span className="text-sm font-semibold">Talent Scout</span>
          <span className="hidden truncate text-sm text-fg-subtle md:inline">Market briefs from live job postings</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="lg:hidden">
            <Segmented<View> value={view} options={[["chat", "Chat"], ["brief", "Brief"]]} onChange={setView} />
          </div>
          {phase !== "idle" && (
            <Button
              onClick={() => {
                reset();
                setView("chat");
              }}
            >
              <Plus />
              New run
            </Button>
          )}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <Chat
          state={state}
          onStart={start}
          onResume={resume}
          onReset={reset}
          onShowBrief={() => setView("brief")}
          className={cn("w-full border-border lg:w-[420px] lg:shrink-0 lg:border-r", view === "brief" && "max-lg:hidden")}
        />
        <main className={cn("@container min-w-0 flex-1 overflow-y-auto", view === "chat" && "max-lg:hidden")}>
          <div className="mx-auto max-w-[1080px] px-4 py-6 lg:px-8">
            {phase === "done" && result ? (
              <BriefView result={result} />
            ) : phase === "running" ? (
              <BriefSkeleton label={working(state)} />
            ) : phase === "paused" ? (
              <BriefSkeleton label="Waiting for your answer in the chat" />
            ) : (
              <EmptyState />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
