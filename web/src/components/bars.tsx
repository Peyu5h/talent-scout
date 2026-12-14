import { cn } from "../lib/format";

export type Bar = { label: string; value: number; display: string; title: string };

type Props = { rows: Bar[]; max: number; track?: boolean; active?: string | null; onSelect?: (label: string) => void };

// one series, so one ink: a neutral bar per row, the number at its tip, the rest on hover and in the row itself
export function Bars({ rows, max, track, active, onSelect }: Props) {
  return (
    <ul className="flex flex-col py-1.5">
      {rows.map((r) => {
        const width = max ? Math.max((r.value / max) * 100, 1.5) : 0;
        const on = active === r.label;
        const Tag = onSelect ? "button" : "div";
        return (
          <li key={r.label}>
            <Tag
              {...(onSelect ? { type: "button" as const, onClick: () => onSelect(r.label), "aria-pressed": on } : {})}
              title={r.title}
              className={cn(
                "group -mx-2 grid h-7 w-[calc(100%+1rem)] grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-3 rounded-sm px-2 text-left transition-colors",
                onSelect && "hover:bg-hover",
                on && "bg-active",
              )}
            >
              <span className={cn("truncate text-sm", on ? "text-fg" : "text-fg-muted group-hover:text-fg")}>{r.label}</span>
              <span className={cn("relative h-1.5", track && "rounded-r-[3px] bg-track")}>
                <span
                  className={cn(
                    "absolute inset-y-0 left-0 rounded-r-[3px] transition-colors",
                    on ? "bg-fg" : "bg-bar group-hover:bg-fg",
                  )}
                  style={{ width: `${width}%` }}
                />
              </span>
              <span className="text-right font-mono text-xs text-fg tabular-nums">{r.display}</span>
            </Tag>
          </li>
        );
      })}
    </ul>
  );
}
