import { useCallback, useEffect, useReducer, useRef } from "react";
import { type Answer, type Done, getRun, type Pause, resumeRun, type RunEvent, type Snapshot, startRun } from "./api";

export type Step = { kind: "step"; node: string | null; note: string; at: number | null };

// the chat thread: what the user said, what each node did, and pauses already answered
export type Item = { kind: "user"; text: string } | Step | { kind: "asked"; pause: Pause };

export type Phase = "idle" | "running" | "paused" | "done" | "stopped" | "error";

export type RunState = {
  phase: Phase;
  run: string | null;
  text: string;
  items: Item[];
  started: number | null;
  pause: Pause | null;
  result: Done | null;
  error: string | null;
};

type Action =
  | { type: "start"; text: string }
  | { type: "resume"; reply: string | null }
  | { type: "run"; run: string }
  | { type: "step"; node: string; note: string }
  | { type: "snapshot"; snap: Snapshot; restored?: boolean }
  | { type: "error"; message: string }
  | { type: "reset" };

const initial: RunState = {
  phase: "idle",
  run: null,
  text: "",
  items: [],
  started: null,
  pause: null,
  result: null,
  error: null,
};

function reducer(state: RunState, action: Action): RunState {
  switch (action.type) {
    case "start":
      return { ...initial, phase: "running", text: action.text, items: [{ kind: "user", text: action.text }], started: Date.now() };
    case "resume": {
      const items = [...state.items];
      if (state.pause) items.push({ kind: "asked", pause: state.pause });
      if (action.reply) items.push({ kind: "user", text: action.reply });
      return { ...state, phase: "running", items, pause: null, error: null, started: state.started ?? Date.now() };
    }
    case "run":
      return { ...state, run: action.run };
    case "step": {
      const at = state.started ? Date.now() - state.started : null;
      return { ...state, items: [...state.items, { kind: "step", node: action.node, note: action.note, at }] };
    }
    case "snapshot": {
      const { snap } = action;
      // a saved run comes back as its notes only, the answers live in the brief's run notes
      const items: Item[] = action.restored
        ? [{ kind: "user", text: snap.text }, ...snap.notes.map((note) => ({ kind: "step" as const, node: null, note, at: null }))]
        : state.items;
      const base = { ...state, run: snap.run, text: state.text || snap.text, items, error: null };
      if (snap.status === "paused") return { ...base, phase: "paused", pause: snap.pause };
      if (snap.status === "done") return { ...base, phase: "done", pause: null, result: snap };
      return { ...base, phase: "stopped", pause: null };
    }
    case "error":
      return { ...state, phase: "error", error: action.message };
    case "reset":
      return initial;
  }
}

function userId() {
  let id = localStorage.getItem("scout:user");
  if (!id) {
    id = crypto.randomUUID().slice(0, 12);
    localStorage.setItem("scout:user", id);
  }
  return id;
}

function setHash(run: string | null) {
  history.replaceState(null, "", run ? `#run=${run}` : location.pathname + location.search);
}

export function useRun() {
  const [state, dispatch] = useReducer(reducer, initial);
  const abort = useRef<AbortController | null>(null);
  const runRef = useRef<string | null>(null);

  const consume = useCallback(async (stream: (signal: AbortSignal) => AsyncGenerator<RunEvent>) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    let ended = false;
    try {
      for await (const e of stream(controller.signal)) {
        if (e.event === "run") {
          runRef.current = e.data.run;
          setHash(e.data.run);
          dispatch({ type: "run", run: e.data.run });
        } else if (e.event === "step") dispatch({ type: "step", ...e.data });
        else if (e.event === "error") {
          ended = true;
          dispatch({ type: "error", message: e.data.message });
        } else {
          ended = true;
          dispatch({ type: "snapshot", snap: e.data });
        }
      }
      // the connection closed without a final event, ask the server where the run got to
      if (!ended && runRef.current) dispatch({ type: "snapshot", snap: await getRun(runRef.current) });
    } catch (err) {
      if (controller.signal.aborted) return;
      dispatch({ type: "error", message: err instanceof Error ? err.message : String(err) });
    }
  }, []);

  const start = useCallback(
    (text: string, review: boolean) => {
      runRef.current = null;
      dispatch({ type: "start", text });
      return consume((signal) => startRun(text, review, userId(), signal));
    },
    [consume],
  );

  const resume = useCallback(
    (answer: Answer, reply: string | null = null) => {
      const run = runRef.current;
      if (!run) return;
      dispatch({ type: "resume", reply });
      return consume((signal) => resumeRun(run, answer, userId(), signal));
    },
    [consume],
  );

  const reset = useCallback(() => {
    abort.current?.abort();
    runRef.current = null;
    setHash(null);
    dispatch({ type: "reset" });
  }, []);

  useEffect(() => {
    const run = new URLSearchParams(location.hash.slice(1)).get("run");
    if (!run) return;
    const controller = new AbortController();
    runRef.current = run;
    getRun(run, controller.signal)
      .then((snap) => dispatch({ type: "snapshot", snap, restored: true }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setHash(null);
        runRef.current = null;
        const message = err instanceof Error ? err.message : String(err);
        dispatch({
          type: "error",
          message: message === "no such run" ? "This link points to a run the server does not have, it may have been cleared by a redeploy." : message,
        });
      });
    return () => controller.abort();
  }, []);

  return { state, start, resume, reset };
}

// what runs next, going by the last node that finished
const NEXT: Record<string, string> = {
  intake: "Planning the searches",
  plan: "Fetching postings",
  review: "Fetching postings",
  fetch: "Tagging postings",
  broaden: "Fetching more postings",
  analyse: "Tagging postings",
  aggregate: "Writing the brief",
};

export function working({ items }: RunState) {
  const [before, last] = items.slice(-2);
  if (last?.kind === "user" && before?.kind === "asked") return before.pause.type === "plan" ? "Fetching postings" : "Reading your answers";
  const step = items.findLast((i) => i.kind === "step");
  return NEXT[step?.kind === "step" ? (step.node ?? "") : ""] ?? "Reading the request";
}
