const { buildLoadScenarios } = require("../test-data/load-scenarios");

function registerTests() {
  const scenarios = buildLoadScenarios();

  return scenarios.map((sc, idx) => {
    const id = `LOAD-${String(idx + 1).padStart(3, "0")}`;
    return {
      id,
      category: "load",
      subCategory: sc.subCategory,
      title: sc.title,
      target: sc.target,
      concurrency: sc.concurrency,
      thresholds: sc.thresholds,
      expectedResult: `Avg <= ${sc.thresholds.avgMs}ms, P95 <= ${sc.thresholds.p95Ms}ms, Errors <= ${sc.thresholds.maxErrorPct}%`,
      severity: sc.concurrency >= 250 ? "High" : "Medium",
      execute: async (ctx) => {
        if (!ctx.loadRunner?.runScenario) {
          return {
            status: "NOT TESTED",
            durationMs: 0,
            actualResult: "Load runner unavailable or target server offline.",
          };
        }
        const res = await ctx.loadRunner.runScenario(sc);
        return {
          ...res,
          expectedResult: `Avg <= ${sc.thresholds.avgMs}ms, P95 <= ${sc.thresholds.p95Ms}ms, Errors <= ${sc.thresholds.maxErrorPct}%`,
        };
      },
    };
  });
}

module.exports = { registerTests };
