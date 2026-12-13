import { ArrowRight } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button, Kbd, Label, Textarea } from "./ui";

const EXAMPLES = [
  "Senior backend engineer in London",
  "Registered nurse in Pune, INR",
  "Need someone for our shop",
];

type Props = { busy: boolean; onSubmit: (text: string, review: boolean) => void };

export function RequestForm({ busy, onSubmit }: Props) {
  const [text, setText] = useState("");
  const [review, setReview] = useState(true);
  const valid = text.trim().length >= 3;

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (valid && !busy) onSubmit(text.trim(), review);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 p-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="request">Hiring request</Label>
        <Textarea
          id="request"
          rows={4}
          maxLength={500}
          value={text}
          disabled={busy}
          placeholder="Role, location and anything else that matters, e.g. a mid-level data engineer in Austin, hybrid"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          }}
        />
      </div>

      <label className="flex items-start gap-2 text-sm text-fg-muted select-none">
        <input
          type="checkbox"
          checked={review}
          disabled={busy}
          onChange={(e) => setReview(e.target.checked)}
          className="mt-[3px] size-3.5 accent-fg"
        />
        <span>
          Review the search plan before fetching
          <span className="block text-xs text-fg-subtle">Pauses so you can edit titles, place and dates.</span>
        </span>
      </label>

      <div className="flex items-center justify-between gap-2">
        <span className="hidden items-center gap-1 text-xs text-fg-subtle sm:flex">
          <Kbd>Ctrl</Kbd>
          <Kbd>Enter</Kbd>
        </span>
        <Button type="submit" variant="primary" disabled={!valid || busy} className="ml-auto">
          Run scout
          <ArrowRight />
        </Button>
      </div>

      {!busy && !text && (
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <span className="text-xs text-fg-subtle">Try</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setText(ex)}
              className="-mx-1.5 rounded-sm px-1.5 py-1 text-left text-sm text-fg-muted transition-colors hover:bg-hover hover:text-fg"
            >
              {ex}
            </button>
          ))}
        </div>
      )}
    </form>
  );
}
