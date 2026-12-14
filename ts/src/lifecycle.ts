import type { ReporterDefinition } from "./reporter.ts";
import { __exportReporter } from "./reporter.ts";

export interface LifecycleStartEvent {
  run_id: string;
  environment: { os: string; arch: string; env_values: string };
  configuration: unknown;
  scenario: { steps: unknown[]; before: unknown[]; after: unknown[] };
}

export interface LifecycleIterationEvent {
  vu_id: number;
  iteration: number;
}

export interface LifecycleStepEvent {
  phase: "before" | "after" | "step" | "check" | "thresholds";
  step?: string;
  action?: string;
  vu_id?: number;
  iteration?: number;
  error?: unknown;
}

export interface LifecycleStdoutEvent {
  phase: "before" | "after" | "step" | "check";
  step: string;
  action: string;
  vu_id?: number;
  iteration?: number;
  text: string;
}

export interface LifecycleReporterDefinition extends ReporterDefinition {
  onStart?(event: LifecycleStartEvent): void;
  onBefore?(event: { run_id: string }): void;
  onIteration?(event: LifecycleIterationEvent): void;
  onStep?(event: LifecycleStepEvent): void;
  onStdout?(event: LifecycleStdoutEvent): void;
  onError?(event: LifecycleStepEvent): void;
  onAfter?(event: { run_id: string }): void;
}

type LifecycleEventName = "onStart" | "onBefore" | "onIteration" | "onStep" | "onStdout" | "onError" | "onAfter";

export function hasLifecycleHooks(def: ReporterDefinition): boolean {
  const names: LifecycleEventName[] = ["onStart", "onBefore", "onIteration", "onStep", "onStdout", "onError", "onAfter"];
  return names.some((name) => typeof (def as LifecycleReporterDefinition)[name] === "function");
}

type EventResult = void | { tag: "err"; val: string };

export function __exportLifecycleReporter(def: LifecycleReporterDefinition, emitFile: (name: string, contents: string) => void) {
  const event = (name: string, eventJson: string): EventResult => {
    try {
      const payload = JSON.parse(eventJson);
      const hook = def[name as LifecycleEventName] as ((payload: unknown) => void) | undefined;
      hook?.(payload);
    } catch (error) {
      return { tag: "err", val: error instanceof Error ? error.message : String(error) };
    }
  };
  return {
    reporter: __exportReporter(def, emitFile),
    lifecycle: {
      onStart: (json: string) => event("onStart", json),
      onBefore: (json: string) => event("onBefore", json),
      onIteration: (json: string) => event("onIteration", json),
      onStep: (json: string) => event("onStep", json),
      onStdout: (json: string) => event("onStdout", json),
      onError: (json: string) => event("onError", json),
      onAfter: (json: string) => event("onAfter", json),
    },
  };
}

export function testLifecycle(
  def: LifecycleReporterDefinition,
  report: Parameters<ReporterDefinition["onReport"]>[0],
  events: Array<{ name: string; payload: unknown }>,
  config: unknown = {},
) {
  const emitted: string[] = [];
  const files: Record<string, string> = {};
  const glue = __exportLifecycleReporter(def, (name, contents) => {
    files[name] = contents;
  });
  for (const { name, payload } of events) {
    const hook = glue.lifecycle[name as LifecycleEventName] as (json: string) => EventResult;
    const result = hook(JSON.stringify(payload));
    if (result?.tag === "err") throw new Error(result.val);
    emitted.push(name);
  }
  const summary = glue.reporter.onReport(JSON.stringify(report), JSON.stringify(config));
  if (typeof summary === "object") throw new Error(summary.val);
  return { summary, files, events: emitted };
}
