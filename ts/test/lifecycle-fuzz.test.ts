import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  defineReporter,
  testLifecycle,
  __exportLifecycleReporter,
  type LifecycleReporterDefinition,
  type ReportV1,
} from "../src/index.ts";

function rng(state: { value: number }): number {
  let x = state.value | 0;
  x ^= x << 13;
  x ^= x >> 7;
  x ^= x << 17;
  state.value = x | 0;
  return x >>> 0;
}

const report = {
  schemaVersion: "report@v1",
  run: { run_id: "fuzz", engine: "native", perfscale_version: "test", started_at: "now", duration_s: 1 },
  seq: null,
  samples: [],
} as ReportV1;

describe("lifecycle reporter property and fuzz coverage", () => {
  it("keeps event order and final reporting for random valid sequences", () => {
    const state = { value: 0x5eedcafe };
    const names = ["onStart", "onBefore", "onIteration", "onStep", "onStdout", "onError", "onAfter"] as const;
    for (let run = 0; run < 250; run++) {
      const expected: string[] = [];
      const definition: LifecycleReporterDefinition = {
        onStart() { expected.push("onStart"); },
        onBefore() { expected.push("onBefore"); },
        onIteration() { expected.push("onIteration"); },
        onStep() { expected.push("onStep"); },
        onStdout() { expected.push("onStdout"); },
        onError() { expected.push("onError"); },
        onAfter() { expected.push("onAfter"); },
        onReport() {
          expected.push("onReport");
          return `${expected.length} events`;
        },
      };
      const def = defineReporter(definition);
      const events: Array<{ name: typeof names[number], payload: unknown }> = [{ name: "onStart", payload: { run_id: "fuzz" } }];
      const count = 4 + (rng(state) % 24);
      for (let i = 0; i < count; i++) {
        const name = names[1 + (rng(state) % (names.length - 1))]!;
        events.push({ name, payload: { index: i, text: `😀${rng(state)}` } });
      }
      const result = testLifecycle(def, report, events);
      assert.equal(result.summary, `${result.events.length + 1} events`);
      assert.deepEqual(result.events, ["onStart", ...events.slice(1).map((event) => event.name)]);
    }
  });

  it("maps 5000 malformed event payloads to errors without trapping", () => {
    const state = { value: 0x0badc0de };
    const def = defineReporter({ onReport() {} }) as LifecycleReporterDefinition;
    const glue = __exportLifecycleReporter(def, () => {});
    const names = ["onStart", "onBefore", "onIteration", "onStep", "onStdout", "onError", "onAfter"] as const;
    for (let i = 0; i < 5000; i++) {
      const malformed = ["{", "[1,2", "\"unterminated", `{"x":`][i % 4]!;
      const result = glue.lifecycle[names[i % names.length]!](malformed);
      assert.ok(result && result.tag === "err", `iteration ${i} was accepted`);
    }
  });

  it("turns hook exceptions into event errors", () => {
    const definition: LifecycleReporterDefinition = {
      onStart() { throw new Error("expected failure"); },
      onReport() {},
    };
    const def = defineReporter(definition);
    const glue = __exportLifecycleReporter(def, () => {});
    assert.deepEqual(glue.lifecycle.onStart("{}"), { tag: "err", val: "expected failure" });
  });
});
