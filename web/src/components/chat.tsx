import { ArrowRight, ArrowUp, CircleAlert, RotateCcw } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { Answer } from "../lib/api";
import { cn, seconds } from "../lib/format";
import { type Item, type RunState, type Step, working } from "../lib/use-run";
import { OutlookBadge } from "./brief-view";
import { PlanCard, PlanSummary } from "./plan-card";
import { Button, Input, Panel, PanelHead } from "./ui";

const EXAMPLES = ["Senior backend engineer in London", "Registered nurse in Pune, INR", "Need someone for our shop"];

type Props = {
  state: RunState;
  onStart: (text: string, review: boolean) => void;
  onResume: (answer: Answer, reply?: string | null) => void;
  onReset: () => void;
  onShowBrief: () => void;
};

function Bubble({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-[85%] self-end rounded-lg rounded-br-sm bg-active px-3 py-2 text-sm whitespace-pre-line text-fg">{children}</div>
  );
}

function Activity({ steps, live }: { steps: Step[]; live?: string }) {
  return (
    <ol className="ml-1 flex flex-col border-l border-border pl-3" aria-live="polite">
      {steps.map((s, i) => (
        <li key={i} className="grid grid-cols-[64px_1fr_auto] gap-x-2 py-1">
          {s.node && <span className="font-mono text-2xs leading-5 text-fg-subtle">{s.node}</span>}
          <span className={cn("min-w-0 text-sm leading-5 break-words text-fg-muted", !s.node && "col-span-2")}>{s.note}</span>
          <span className="font-mono text-2xs leading-5 text-fg-subtle tabular-nums">{s.at != null ? seconds(s.at) : ""}</span>
        </li>
      ))}
      {live && <li className="animate-shimmer py-1 text-sm leading-5 text-fg">{live}</li>}
    </ol>
  );
}

function Questions({ questions, onSubmit }: { questions: string[]; onSubmit?: (answers: string[], reply: string) => void }) {
  const [answers, setAnswers] = useState(() => questions.map(() => ""));
  const answered = answers.some((a) => a.trim());

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!answered || !onSubmit) return;
    const clean = answers.map((a) => a.trim());
    onSubmit(clean, clean.length === 1 ? clean[0] : clean.map((a, i) => `${i + 1}. ${a || "no answer"}`).join("\n"));
  }

  return (
    <Panel>
      <PanelHead title={onSubmit ? "A few questions first" : "Asked"} meta={onSubmit && "blanks are assumed and noted"} />
      <form onSubmit={submit} className="flex flex-col gap-3 p-3">
        {questions.map((q, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <label htmlFor={`q${i}`} className="flex gap-2 text-sm text-fg">
              <span className="font-mono text-xs leading-5 text-fg-subtle">{i + 1}</span>
              {q}
            </label>
            {onSubmit && (
              <Input
                id={`q${i}`}
                autoFocus={i === 0}
                value={answers[i]}
                maxLength={200}
                onChange={(e) => setAnswers((prev) => prev.map((a, j) => (j === i ? e.target.value : a)))}
                className="ml-[18px]"
              />
            )}
          </div>
        ))}
        {onSubmit && (
          <Button type="submit" variant="primary" size="md" disabled={!answered} className="self-end">
            Continue
            <ArrowRight />
          </Button>
        )}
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
    if (item.kind === "user") blocks.push(<Bubble key={`u${i}`}>{item.text}</Bubble>);
    else if (item.pause.type === "clarify") blocks.push(<Questions key={`a${i}`} questions={item.pause.questions} />);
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
        <Panel>
          <PanelHead title="Brief ready" meta={`${result.stats.postings} postings analysed`} />
          <div className="flex flex-col items-start gap-2.5 p-3">
            <OutlookBadge outlook={result.brief.outlook} />
            <p className="text-sm text-fg-muted">{result.brief.summary}</p>
            <Button className="lg:hidden" onClick={onShowBrief}>
              Open the brief
              <ArrowRight />
            </Button>
          </div>
        </Panel>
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
  const { state, onStart, className } = props;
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

  return (
    <section className={cn("flex min-h-0 flex-col bg-surface", className)}>
      <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
        {phase === "idle" ? (
          <div className="m-auto flex w-full max-w-[320px] flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-medium">Who are you hiring?</h2>
              <p className="text-sm text-fg-muted">
                Describe the role and place. Scout asks if anything is unclear, plans the searches, reads live postings and
                writes a brief where every number traces back to them.
              </p>
            </div>
            <div className="flex flex-col gap-1">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setText(ex);
                    input.current?.focus();
                  }}
                  className="rounded-md border border-border px-3 py-2 text-left text-sm text-fg-muted transition-colors hover:bg-hover hover:text-fg"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Thread {...props} />
        )}
      </div>

      <form onSubmit={send} className="shrink-0 border-t border-border p-3">
        <div className="rounded-lg border border-border-strong transition-[border-color,box-shadow] duration-100 focus-within:border-fg-subtle focus-within:ring-3 focus-within:ring-ring/8">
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
          <div className="flex items-center justify-between gap-2 py-2 pr-2 pl-3">
            <label className="flex items-center gap-1.5 text-xs text-fg-muted select-none">
              <input type="checkbox" checked={review} disabled={busy} onChange={(e) => setReview(e.target.checked)} className="size-3.5 accent-fg" />
              Review the plan before searching
            </label>
            <Button type="submit" variant="primary" disabled={!valid} aria-label="Run scout" className="size-7 px-0">
              <ArrowUp />
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
