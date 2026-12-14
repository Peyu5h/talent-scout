import {
  ArrowRight,
  ArrowUp,
  Check,
  CircleAlert,
  ClipboardCheck,
  Dot,
  Expand,
  FileText,
  ListTodo,
  LoaderCircle,
  type LucideIcon,
  Plus,
  RotateCcw,
  ScanText,
  Search,
  Sigma,
  Tags,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { Answer } from "../lib/api";
import { cn, seconds } from "../lib/format";
import { type Item, type RunState, type Step, working } from "../lib/use-run";
import { OutlookBadge } from "./brief-view";
import { PlanCard, PlanSummary } from "./plan-card";
import { Button, Input, Panel, PanelHead } from "./ui";

const ICONS: Record<string, LucideIcon> = {
  intake: ScanText,
  plan: ListTodo,
  review: ClipboardCheck,
  fetch: Search,
  broaden: Expand,
  analyse: Tags,
  aggregate: Sigma,
  write: FileText,
};

const EXAMPLES = ["Senior backend engineer in London", "Registered nurse in Pune, INR", "Need someone for our shop"];

type Props = {
  state: RunState;
  onStart: (text: string, review: boolean) => void;
  onResume: (answer: Answer, reply?: string | null) => void;
  onReset: () => void;
  onShowBrief: () => void;
};

function Prompt({ children }: { children: ReactNode }) {
  return <div className="max-w-[88%] self-end rounded-lg bg-subtle px-3 py-2 text-sm whitespace-pre-line text-fg">{children}</div>;
}

function Activity({ steps, live }: { steps: Step[]; live?: string }) {
  return (
    <ol className="flex flex-col gap-0.5" aria-live="polite">
      {steps.map((s, i) => {
        const Icon = ICONS[s.node ?? ""] ?? Dot;
        return (
          <li key={i} className="flex gap-2 rounded-sm px-1 py-0.5 text-xs leading-5 hover:bg-hover">
            <Icon className="mt-[3px] size-3.5 shrink-0 text-fg-subtle" />
            <span className="min-w-0 flex-1 break-words text-fg-muted">
              {s.node && <span className="mr-1.5 font-mono text-fg">{s.node}</span>}
              {s.note}
            </span>
            <span className="font-mono text-2xs leading-5 text-fg-subtle tabular-nums">{s.at != null ? seconds(s.at) : ""}</span>
          </li>
        );
      })}
      {live && (
        <li className="flex items-center gap-2 px-1 py-0.5 text-xs leading-5">
          <LoaderCircle className="size-3.5 shrink-0 animate-spin text-fg-subtle" />
          <span className="animate-shimmer text-fg">{live}</span>
        </li>
      )}
    </ol>
  );
}

function Asked({ questions }: { questions: string[] }) {
  return (
    <ol className="flex flex-col gap-1 text-sm text-fg">
      {questions.map((q, i) => (
        <li key={i} className="flex gap-2">
          <span className="font-mono text-xs leading-5 text-fg-subtle">{i + 1}</span>
          {q}
        </li>
      ))}
    </ol>
  );
}

function Questions({ questions, onSubmit }: { questions: string[]; onSubmit: (answers: string[], reply: string) => void }) {
  const [answers, setAnswers] = useState(() => questions.map(() => ""));
  const answered = answers.some((a) => a.trim());

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!answered) return;
    const clean = answers.map((a) => a.trim());
    onSubmit(clean, clean.length === 1 ? clean[0] : clean.map((a, i) => `${i + 1}. ${a || "no answer"}`).join("\n"));
  }

  return (
    <Panel>
      <PanelHead title="A few questions first" meta="blanks are assumed and noted" />
      <form onSubmit={submit} className="flex flex-col gap-3 p-3">
        {questions.map((q, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <label htmlFor={`q${i}`} className="flex gap-2 text-sm text-fg">
              <span className="font-mono text-xs leading-5 text-fg-subtle">{i + 1}</span>
              {q}
            </label>
            <Input
              id={`q${i}`}
              autoFocus={i === 0}
              value={answers[i]}
              maxLength={200}
              onChange={(e) => setAnswers((prev) => prev.map((a, j) => (j === i ? e.target.value : a)))}
              className="ml-[18px]"
            />
          </div>
        ))}
        <Button type="submit" variant="primary" disabled={!answered} className="self-end">
          Continue
          <ArrowRight />
        </Button>
      </form>
    </Panel>
  );
}

function Notice({ title, message, action, onAction, onReset }: { title: string; message: string; action?: string; onAction?: () => void; onReset: () => void }) {
  return (
    <Panel className="border-bad-border">
      <div className="flex gap-2.5 p-3">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-bad" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-sm break-words text-fg-muted">{message}</p>
        </div>
      </div>
      <div className="flex justify-end gap-1.5 border-t border-border px-3 py-2.5">
        <Button variant="ghost" onClick={onReset}>
          Start over
        </Button>
        {onAction && (
          <Button variant="primary" onClick={onAction}>
            <RotateCcw />
            {action}
          </Button>
        )}
      </div>
    </Panel>
  );
}

function Thread({ state, onStart, onResume, onReset, onShowBrief }: Props) {
  const { phase, items, pause, result, error, run } = state;
  const blocks: ReactNode[] = [];
  let steps: Step[] = [];
  const flush = (live?: string) => {
    if (steps.length || live) blocks.push(<Activity key={blocks.length} steps={steps} live={live} />);
    steps = [];
  };
  items.forEach((item: Item, i) => {
    if (item.kind === "step") return void steps.push(item);
    flush();
    if (item.kind === "user") blocks.push(<Prompt key={`u${i}`}>{item.text}</Prompt>);
    else if (item.pause.type === "clarify") blocks.push(<Asked key={`a${i}`} questions={item.pause.questions} />);
    else blocks.push(<PlanSummary key={`a${i}`} plan={item.pause.plan} />);
  });
  flush(phase === "running" ? working(state) : undefined);

  return (
    <>
      {blocks}
      {phase === "paused" && pause?.type === "clarify" && (
        <Questions key={`q${items.length}`} questions={pause.questions} onSubmit={(a, reply) => onResume(a, reply)} />
      )}
      {phase === "paused" && pause?.type === "plan" && <PlanCard key={`p${items.length}`} plan={pause.plan} onSubmit={onResume} />}
      {phase === "done" && result && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-fg">The brief is ready.</p>
          <div className="flex items-center gap-2">
            <OutlookBadge outlook={result.brief.outlook} />
            <span className="text-xs text-fg-muted">{result.stats.postings} postings analysed</span>
          </div>
          <p className="text-sm text-fg-muted">{result.brief.outlook.reason}</p>
          <Button className="lg:hidden" onClick={onShowBrief}>
            Open the brief
            <ArrowRight />
          </Button>
        </div>
      )}
      {phase === "stopped" && (
        <Notice
          title="The run was cut off"
          message="The connection closed before it finished. Progress is saved after every step, so it can carry on from here."
          action="Carry on"
          onAction={() => onResume(null)}
          onReset={onReset}
        />
      )}
      {phase === "error" && (
        <Notice
          title="Something went wrong"
          message={error ?? "unknown error"}
          action={run ? "Carry on" : "Try again"}
          onAction={run ? () => onResume(null) : state.text ? () => onStart(state.text, true) : undefined}
          onReset={onReset}
        />
      )}
    </>
  );
}

export function Chat(props: Props & { className?: string }) {
  const { state, onStart, onReset, className } = props;
  const { phase, items } = state;
  const [text, setText] = useState("");
  const [review, setReview] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = phase === "running" || phase === "paused";
  const valid = text.trim().length >= 3 && !busy;

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [items.length, phase]);

  function send(e?: { preventDefault(): void }) {
    e?.preventDefault();
    if (!valid) return;
    onStart(text.trim(), review);
    setText("");
  }

  const composer = (
    <form onSubmit={send} className="w-full">
      <div className="rounded-lg border border-border-strong bg-surface shadow-ctl transition-[border-color,box-shadow] duration-100 focus-within:border-fg-subtle focus-within:ring-3 focus-within:ring-ring/8">
        <textarea
          id="request"
          ref={input}
          rows={2}
          maxLength={500}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e);
          }}
          placeholder={
            phase === "paused" ? "Answer above to carry on" : busy ? "Working on it" : phase === "idle" ? "Role, location and anything else that matters" : "Ask about another role"
          }
          className="block w-full resize-none bg-transparent px-3 pt-2.5 text-sm leading-5 outline-none placeholder:text-fg-subtle"
        />
        <div className="flex items-center justify-between gap-2 p-1.5 pl-2">
          <button
            type="button"
            aria-pressed={review}
            disabled={busy}
            onClick={() => setReview((r) => !r)}
            title="Pause to approve or edit the search plan before anything is fetched"
            className="inline-flex h-6 items-center gap-1.5 rounded-sm px-1 text-xs text-fg-muted transition-colors hover:text-fg disabled:opacity-50"
          >
            <span className={cn("grid size-3.5 place-items-center rounded-xs border", review ? "border-fg bg-fg text-accent-fg" : "border-border-control")}>
              {review && <Check className="size-2.5" strokeWidth={3} />}
            </span>
            Review plan
          </button>
          <button
            type="submit"
            disabled={!valid}
            aria-label="Run scout"
            className="grid size-7 place-items-center rounded-md bg-accent text-accent-fg transition-colors hover:bg-accent-hover disabled:bg-subtle disabled:text-fg-subtle"
          >
            <ArrowUp className="size-4" />
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <aside className={cn("flex min-h-0 flex-col overflow-hidden bg-surface", className)}>
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border pr-2 pl-4">
        <span className={cn("truncate text-sm font-medium", state.text ? "text-fg" : "text-fg-muted")}>{state.text || "New brief"}</span>
        <Button variant="ghost" size="xs" className="size-7 px-0" aria-label="New run" title="New run" onClick={onReset} disabled={phase === "idle"}>
          <Plus />
        </Button>
      </header>

      {phase === "idle" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6">
          <div className="my-auto flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h2 className="text-lg font-medium">Who are you hiring?</h2>
              <p className="text-sm text-pretty text-fg-muted">Describe the role and the place. Scout asks if anything is unclear, then reads live postings.</p>
            </div>
            {composer}
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-fg-subtle">Try</span>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => {
                      setText(ex);
                      input.current?.focus();
                    }}
                    className="inline-flex h-7 items-center rounded-md border border-border px-2.5 text-xs text-fg-muted transition-colors hover:border-border-strong hover:bg-subtle hover:text-fg"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
            <Thread {...props} />
          </div>
          <div className="shrink-0 px-3 pb-3">{composer}</div>
        </>
      )}
    </aside>
  );
}
