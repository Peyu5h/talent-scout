import { useCallback, useEffect, useReducer, useRef } from "react";
import { type Answer, type Done, getRun, type Pause, resumeRun, type RunEvent, type Snapshot, startRun } from "./api";

export type Step = { node: string; note: string; at: number | null };

export type Phase = "idle" | "running" | "paused" | "done" | "stopped" | "error";

export type RunState = {
  phase: Phase;
  run: string | null;
  text: string;
  steps: Step[];
  started: number | null;
  pause: Pause | null;
  result: Done | null;
  error: string | null;
};

type Action =
  | { type: "start"; text: string }
  | { type: "resume" }
  | { type: "run"; run: string }
  | { type: "step"; node: string; note: string }
  | { type: "snapshot"; snap: Snapshot; restored?: boolean }
  | { type: "error"; message: string }
  | { type: "reset" };

const initial: RunState = {
  phase: "idle",
  run: null,
  text: "",
  steps: [],
  started: null,
  pause: null,
  result: null,
  error: null,
};

// notes read back from a saved run have no node attached, their wording says which one wrote them
const NODES: [RegExp, string][] = [
  [/^(clear|asking|used )/, "intake"],
  [/^plan (edited|approved|edit)/, "review"],
  [/^plan:/, "plan"],
  [/^(round|every search|retries)/, "fetch"],
  [/^(still )?(only \d+|no) postings/, "broaden"],
  [/^batch/, "analyse"],
  [/postings analysed|^left out|^every posting/, "aggregate"],
];

function guess(note: string) {
  return NODES.find(([re]) => re.test(note))?.[1] ?? "write";
}

function reducer(state: RunState, action: Action): RunState {
  switch (action.type) {
    case "start":
      return { ...initial, phase: "running", text: action.text, started: Date.now() };
    case "resume":
      return { ...state, phase: "running", pause: null, error: null, started: state.started ?? Date.now() };
    case "run":
      return { ...state, run: action.run };
    case "step": {
      const at = state.started ? Date.now() - state.started : null;
      return { ...state, steps: [...state.steps, { node: action.node, note: action.note, at }] };
    }
    case "snapshot": {
      const { snap } = action;
      const steps = action.restored ? snap.notes.map((note) => ({ node: guess(note), note, at: null })) : state.steps;
      const base = { ...state, run: snap.run, text: state.text || snap.text, steps, error: null };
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
    (answer: Answer) => {
      const run = runRef.current;
      if (!run) return;
      dispatch({ type: "resume" });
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
