import { defineReporter, type LifecycleReporterDefinition } from "../../src/index.ts";

const events: string[] = [];

export default defineReporter({
  name: "lifecycle",
  onStart(event) {
    events.push(`onStart ${event.run_id}`);
  },
  onBefore() {
    events.push("onBefore");
  },
  onIteration(event) {
    events.push(`onIteration ${event.iteration}`);
  },
  onStep(event) {
    events.push(`onStep ${event.step ?? event.phase}`);
  },
  onStdout(event) {
    events.push(`onStdout ${event.text}`);
  },
  onError(event) {
    events.push(`onError ${event.phase}`);
  },
  onAfter() {
    events.push("onAfter");
  },
  onReport(report, _config, emit) {
    events.push(`onReport ${report.run.run_id}`);
    emit("events.txt", events.join("\n") + "\n");
    return `${events.length} events`;
  },
} as LifecycleReporterDefinition);
