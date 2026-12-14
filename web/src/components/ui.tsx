import type { ComponentProps, ReactNode } from "react";
import type { Confidence } from "../lib/api";
import { cn } from "../lib/format";

const variants = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover active:bg-fg disabled:bg-subtle disabled:text-fg-subtle",
  secondary:
    "border border-border-strong bg-surface text-fg shadow-ctl hover:border-border-control hover:bg-subtle active:bg-active active:shadow-none disabled:text-fg-subtle disabled:shadow-none disabled:hover:border-border-strong disabled:hover:bg-surface",
  ghost: "text-fg-muted hover:bg-hover hover:text-fg active:bg-active disabled:text-fg-subtle",
};

const sizes = { xs: "h-6 px-2 text-xs", sm: "h-7 px-2.5", md: "h-8 px-3" };

type ButtonProps = ComponentProps<"button"> & { variant?: keyof typeof variants; size?: keyof typeof sizes };

export function Button({ variant = "secondary", size = "sm", className, type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium text-sm transition-colors duration-100 disabled:pointer-events-none [&_svg]:size-3.5 [&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}

const field =
  "min-w-0 rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-fg outline-none transition-[border-color,box-shadow] duration-100 placeholder:text-fg-subtle hover:border-border-control focus:border-fg-subtle focus:ring-3 focus:ring-ring/8 disabled:bg-subtle disabled:text-fg-subtle aria-invalid:border-bad";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(field, "h-8", className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-xs font-medium text-fg-muted", className)} {...props} />;
}

export function Panel({ className, ...props }: ComponentProps<"section">) {
  return <section className={cn("rounded-lg border border-border bg-surface", className)} {...props} />;
}

export function PanelHead({ title, meta, children }: { title: ReactNode; meta?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex min-h-10 items-center justify-between gap-3 border-b border-border px-4 py-2">
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="shrink-0 text-sm font-medium">{title}</h2>
        {meta && <span className="truncate text-xs text-fg-subtle">{meta}</span>}
      </div>
      {children}
    </header>
  );
}

// a titled block of the brief: a hairline under the heading instead of a box
export function Section({ title, meta, action, className, children, ...props }: Omit<ComponentProps<"section">, "title"> & { title: ReactNode; meta?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col", className)} {...props}>
      <header className="flex min-h-8 items-end justify-between gap-3 border-b border-border pb-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 className="shrink-0 text-sm font-medium text-fg">{title}</h2>
          {meta && <span className="truncate text-xs text-fg-subtle">{meta}</span>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-shimmer rounded-sm bg-track", className)} />;
}

export function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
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

const levels: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };

export function ConfidenceTag({ value }: { value: Confidence }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-fg-muted" title={`${value} confidence`}>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={cn("h-2.5 w-1 rounded-[1px]", i <= levels[value] ? "bg-fg" : "bg-border-strong")} />
        ))}
      </span>
      {value}
    </span>
  );
}

export function FactId({ id, active, onClick }: { id: string; active?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-5 items-center rounded-xs border px-1 font-mono text-2xs tabular-nums transition-colors",
        active ? "border-fg bg-fg text-accent-fg" : "border-border-strong text-fg-muted hover:border-border-control hover:text-fg",
      )}
    >
      {id}
    </button>
  );
}
