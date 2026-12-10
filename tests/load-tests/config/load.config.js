module.exports = {
  baseUrl: process.env.MENTORA_BASE_URL || "http://127.0.0.1:3199",
  concurrencyTiers: [1, 10, 50, 100, 250, 500],
  maxAllowedVUs: Number(process.env.LOAD_MAX_VUS || 500),
  slaByTier: {
    1: { p95Ms: 800, avgMs: 450, maxErrorPct: 0.5 },
    10: { p95Ms: 1200, avgMs: 700, maxErrorPct: 1.0 },
    50: { p95Ms: 2000, avgMs: 1200, maxErrorPct: 1.5 },
    100: { p95Ms: 3000, avgMs: 1800, maxErrorPct: 2.0 },
    250: { p95Ms: 4500, avgMs: 2800, maxErrorPct: 3.0 },
    500: { p95Ms: 7500, avgMs: 4500, maxErrorPct: 5.0 },
  },
};
