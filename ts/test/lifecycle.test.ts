import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  defineReporter,
  hasLifecycleHooks,
  testLifecycle,
  type LifecycleReporterDefinition,
  type ReportV1,
} from "../src/index.ts";

const report = {
  schemaVersion: "report@v1",
  run: { run_id: "run-1", engine: "native", perfscale_version: "test", started_at: "now", duration_s: 1 },
  seq: null,
  samples: [],
} as ReportV1;

describe("lifecycle reporters", () => {
  it("detects hooks without requiring them for final-only reporters", () => {
    assert.equal(hasLifecycleHooks(defineReporter({ onReport() {} })), false);
    assert.equal(
      hasLifecycleHooks(defineReporter({ onStart() {}, onReport() {} } as LifecycleReporterDefinition)),
      true,
    );
  });

  it("runs every event before the final report and preserves definition state", () => {
    const seen: string[] = [];
    const definition: LifecycleReporterDefinition = {
      onStart(event: { run_id: string }) {
        seen.push(`start:${event.run_id}`);
      },
      onBefore() {
        seen.push("before");
      },
      onIteration(event: { iteration: number }) {
        seen.push(`iteration:${event.iteration}`);
      },
      onStep(event: { step?: string }) {
        seen.push(`step:${event.step}`);
      },
      onStdout(event: { text: string }) {
        seen.push(`stdout:${event.text}`);
      },
      onError(event: { phase: string }) {
        seen.push(`error:${event.phase}`);
      },
      onAfter() {
        seen.push("after");
      },
      onReport(report) {
        seen.push(`report:${report.run.run_id}`);
        return seen.join(",");
      },
    };
    const def = defineReporter(definition);
    const result = testLifecycle(def, report, [
      { name: "onStart", payload: { run_id: "run-1", environment: {}, configuration: {}, scenario: {} } },
      { name: "onBefore", payload: { run_id: "run-1" } },
      { name: "onIteration", payload: { vu_id: 1, iteration: 1 } },
      { name: "onStep", payload: { phase: "step", step: "login" } },
      { name: "onStdout", payload: { phase: "step", step: "login", action: "std/log@v1", text: "hello" } },
      { name: "onError", payload: { phase: "check" } },
      { name: "onAfter", payload: { run_id: "run-1" } },
    ]);
    assert.equal(
      result.summary,
      "start:run-1,before,iteration:1,step:login,stdout:hello,error:check,after,report:run-1",
    );
    assert.deepEqual(result.events, ["onStart", "onBefore", "onIteration", "onStep", "onStdout", "onError", "onAfter"]);
  });
});


describe("lifecycle mutation coverage", () => {
  it("detects each lifecycle hook independently", () => {
    for (const name of ["onStart", "onBefore", "onIteration", "onStep", "onStdout", "onError", "onAfter"] as const) {
      const definition: LifecycleReporterDefinition = { onReport() {}, [name]: () => {} };
      assert.equal(hasLifecycleHooks(definition), true, name);
      assert.equal(hasLifecycleHooks(defineReporter({ onReport() {} })), false, `${name} missing`);
    }
  });

  it("allows events with no registered hooks", () => {
    const def = defineReporter({ onReport() { return "done"; } }) as LifecycleReporterDefinition;
    const result = testLifecycle(def, report, [
      { name: "onBefore", payload: {} },
      { name: "onIteration", payload: {} },
      { name: "onStep", payload: {} },
      { name: "onError", payload: {} },
      { name: "onAfter", payload: {} },
    ]);
    assert.equal(result.summary, "done");
  });

  it("collects emitted files", () => {
    const def = defineReporter({
      onReport(_report, _config, emit) {
        emit("events.txt", "complete");
      },
    }) as LifecycleReporterDefinition;
    const result = testLifecycle(def, report, []);
    assert.equal(result.files["events.txt"], "complete");
  });

  it("propagates event and final report errors", () => {
    const definition: LifecycleReporterDefinition = {
      onStart() { throw new Error("event failed"); },
      onReport() {},
    };
    const def = defineReporter(definition);
    assert.throws(
      () => testLifecycle(def, report, [{ name: "onStart", payload: {} }]),
      /event failed/,
    );
    const failing = defineReporter({
      onReport() { throw new Error("report failed"); },
    }) as LifecycleReporterDefinition;
    assert.throws(() => testLifecycle(failing, report, []), /report failed/);
  });
});
