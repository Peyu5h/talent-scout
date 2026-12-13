export const API_URL = (import.meta.env.VITE_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export type Confidence = "high" | "medium" | "low";

export type Plan = {
  titles: string[];
  where: string | null;
  country: string;
  max_days_old: number;
  target: number;
  title_only: boolean;
};

export type Pause = { type: "clarify"; questions: string[] } | { type: "plan"; plan: Plan };

export type Fact = { id: string; text: string; postings: number; confidence: Confidence; ids: string[] };

export type Insight = { finding: string; confidence: Confidence; postings: number; facts: string[] };

export type Outlook = { label: "Favourable" | "Competitive" | "Hard to fill"; reason: string };

export type Brief = {
  role: string;
  location: string;
  currency: string;
  summary: string;
  insights: Insight[];
  recommendation: {
    title: string;
    salary_low: number | null;
    salary_high: number | null;
    salary_basis: string;
    skills: string[];
  };
  outlook: Outlook;
  facts: Fact[];
  notes: {
    questions: Record<string, string>[];
    searches: string[];
    postings_fetched: number;
    postings_analysed: number;
    assumptions: string[];
    decisions: string[];
  };
};

export type Band = {
  postings: number;
  median: number;
  p25: number;
  p75: number;
  rescaled: Record<string, number>;
  dropped: string[];
  ids: string[];
};

export type Salary = {
  currency: string;
  period: string;
  disclosed: number;
  disclosed_share: number;
  disclosed_ids?: string[];
  advertised: Band | null;
  estimated: Band | null;
};

export type Stats = {
  postings: number;
  tagged: number;
  levels: Record<string, number>;
  work_mode: Record<string, number>;
  recency: { dated: number; last_7: number; last_14: number; last_30: number; median_age_days: number | null };
  employers: { distinct: number; top: { name: string; postings: number }[] };
  salary: Salary;
  with_skills: number;
  skills: { skill: string; postings: number; share: number; ids: string[] }[];
  focus?: { level: string; postings: number; salary: Salary };
};

export type Posting = {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  created: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_predicted: boolean;
  contract: string | null;
  url: string | null;
};

type Base = { run: string; text: string; notes: string[] };

export type Snapshot =
  | (Base & { status: "paused"; pause: Pause })
  | (Base & { status: "done"; brief: Brief; markdown: string; stats: Stats; postings: Posting[]; off_topic: string[] })
  | (Base & { status: "stopped" | "empty" });

export type Done = Extract<Snapshot, { status: "done" }>;

export type RunEvent =
  | { event: "run"; data: { run: string } }
  | { event: "step"; data: { node: string; note: string } }
  | { event: "pause" | "brief"; data: Snapshot }
  | { event: "error"; data: { message: string } };

export type Answer = string[] | Partial<Plan> | boolean | null;

async function failure(res: Response): Promise<Error> {
  const body = await res.json().catch(() => null);
  const detail = body?.detail;
  const text = typeof detail === "string" ? detail : Array.isArray(detail) ? detail[0]?.msg : null;
  return new Error(text ?? `request failed with ${res.status}`);
}

// EventSource only does GET, so the stream is read by hand
async function* events(res: Response): AsyncGenerator<RunEvent> {
  if (!res.ok || !res.body) throw await failure(res);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value.replace(/\r\n/g, "\n");
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      let name = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) name = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      }
      if (data.length) yield { event: name, data: JSON.parse(data.join("\n")) } as RunEvent;
    }
  }
}

function post(path: string, body: unknown, signal?: AbortSignal) {
  return fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });
}

export async function* startRun(text: string, review: boolean, user: string, signal?: AbortSignal) {
  yield* events(await post("/runs", { text, review, user }, signal));
}

export async function* resumeRun(run: string, answer: Answer, user: string, signal?: AbortSignal) {
  yield* events(await post(`/runs/${run}/resume`, { answer, user }, signal));
}

export async function getRun(run: string, signal?: AbortSignal): Promise<Snapshot> {
  const res = await fetch(`${API_URL}/runs/${run}`, { signal });
  if (!res.ok) throw await failure(res);
  return res.json();
}

export async function health(signal?: AbortSignal): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/health`, { signal });
    return res.ok;
  } catch {
    return false;
  }
}
