import { CircleAlert, CirclePause } from "lucide-react";
import type { ReactNode } from "react";
import { cn, seconds } from "../lib/format";
import type { Phase, Step } from "../lib/use-run";
import { Skeleton } from "./ui";

type Props = { steps: Step[]; phase: Phase };

function Row({ node, children, at, last }: { node: string; children: ReactNode; at?: number | null; last?: boolean }) {
  return (
    <li className="relative grid grid-cols-[12px_64px_1fr_auto] gap-x-2 py-1.5">
      {!last && <span className="absolute top-[18px] bottom-[-6px] left-[5.5px] w-px bg-border" aria-hidden />}
      <span className="mt-[6px] size-[7px] justify-self-center rounded-full bg-fg-subtle" aria-hidden />
      <span className="pt-px font-mono text-2xs leading-[18px] text-fg-subtle">{node}</span>
      <span className="min-w-0 text-sm leading-5 break-words text-fg">{children}</span>
      <span className="pt-px font-mono text-2xs leading-[18px] text-fg-subtle tabular-nums">{at != null ? seconds(at) : ""}</span>
    </li>
  );
}

export function Timeline({ steps, phase }: Props) {
  if (!steps.length && phase === "idle") {
    return <p className="px-4 py-6 text-sm text-fg-subtle">Each decision the agent makes shows up here as it happens.</p>;
  }

  return (
    <ol className="px-4 py-2" aria-live="polite">
      {steps.map((s, i) => (
        <Row key={i} node={s.node} at={s.at} last={i === steps.length - 1 && phase !== "running" && phase !== "paused"}>
          {s.note}
        </Row>
      ))}

      {phase === "running" && (
        <li className="grid grid-cols-[12px_64px_1fr] items-center gap-x-2 py-2">
          <span className="size-[7px] justify-self-center rounded-full border border-fg-subtle" aria-hidden />
          <span className="font-mono text-2xs text-fg-subtle">working</span>
          <Skeleton className="h-2 w-2/3" />
        </li>
      )}

      {(phase === "paused" || phase === "stopped" || phase === "error") && (
        <li
          className={cn(
            "grid grid-cols-[12px_1fr] items-center gap-x-2 py-2 text-sm [&_svg]:size-3.5",
            phase === "error" ? "text-bad-text" : "text-fg-muted",
          )}
        >
          {phase === "error" ? <CircleAlert /> : <CirclePause />}
          <span>
            {phase === "paused" && "Waiting for your input"}
            {phase === "stopped" && "Run was cut off, it can carry on from here"}
            {phase === "error" && "Run stopped on an error"}
          </span>
        </li>
      )}
    </ol>
  );
}
