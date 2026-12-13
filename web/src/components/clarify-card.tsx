import { ArrowRight } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button, Input, Label, Panel, PanelHead } from "./ui";

type Props = { questions: string[]; onAnswer: (answers: string[]) => void };

export function ClarifyCard({ questions, onAnswer }: Props) {
  const [answers, setAnswers] = useState(() => questions.map(() => ""));
  const answered = answers.some((a) => a.trim());

  function submit(e: FormEvent) {
    e.preventDefault();
    if (answered) onAnswer(answers.map((a) => a.trim()));
  }

  return (
    <Panel>
      <PanelHead title="A few questions first" meta={`${questions.length} of up to 3`} />
      <form onSubmit={submit} className="flex flex-col gap-4 p-4">
        <p className="text-sm text-fg-muted">
          The request leaves out something that changes the search. Answer what you can, anything left blank is
          assumed and noted in the brief.
        </p>
        {questions.map((q, i) => (
          <div key={q} className="flex flex-col gap-1.5">
            <Label htmlFor={`q${i}`} className="flex gap-2 text-sm font-normal text-fg">
              <span className="font-mono text-xs leading-5 text-fg-subtle">{i + 1}</span>
              {q}
            </Label>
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
        <div className="flex justify-end border-t border-border pt-3">
          <Button type="submit" variant="primary" disabled={!answered}>
            Continue
            <ArrowRight />
          </Button>
        </div>
      </form>
    </Panel>
  );
}
