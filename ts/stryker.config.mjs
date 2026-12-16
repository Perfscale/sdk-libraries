/** @type {import('@stryker-mutator/api/core').StrykerOptions} */
export default {
  mutate: ["src/lifecycle.ts"],
  testRunner: "command",
  commandRunner: {
    command: "node --experimental-strip-types --test test/lifecycle.test.ts test/lifecycle-fuzz.test.ts",
  },
  coverageAnalysis: "off",
  reporters: ["clear-text", "progress"],
  timeoutMS: 120000,
};
