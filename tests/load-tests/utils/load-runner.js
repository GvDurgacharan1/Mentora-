const http = require("http");
const https = require("https");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { execFileSync } = require("child_process");
const { performance } = require("perf_hooks");

function detectK6Binary() {
  try {
    const out = execFileSync("k6", ["version"], { timeout: 3000, stdio: ["ignore", "pipe", "ignore"] })
      .toString("utf8")
      .trim();
    return { installed: true, version: out };
  } catch {
    return { installed: false, version: null };
  }
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function singleHttpRequest(urlObj, method, body, agent, timeoutMs = 15000, allowReusedRetry = true) {
  return new Promise((resolve) => {
    const mod = urlObj.protocol === "https:" ? https : http;
    const t0 = performance.now();
    const headers = body
      ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) }
      : {};

    const req = mod.request(
      {
        hostname: urlObj.hostname,
        port: urlObj.port || (urlObj.protocol === "https:" ? 443 : 80),
        path: `${urlObj.pathname}${urlObj.search}`,
        method,
        headers,
        agent,
        timeout: timeoutMs,
      },
      (res) => {
        let bytes = 0;
        res.on("data", (chunk) => {
          bytes += chunk.length;
        });
        res.on("end", () => {
          resolve({
            ok: true,
            status: res.statusCode || 0,
            latencyMs: performance.now() - t0,
            bytes,
          });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("timeout"));
    });

    req.on("error", (err) => {
      if (
        allowReusedRetry &&
        req.reusedSocket &&
        (err.code === "ECONNRESET" || err.code === "EPIPE")
      ) {
        singleHttpRequest(urlObj, method, body, agent, timeoutMs, false).then(resolve);
        return;
      }
      resolve({
        ok: false,
        status: 0,
        latencyMs: performance.now() - t0,
        bytes: 0,
        error: err.message,
      });
    });

    if (body) req.write(body);
    req.end();
  });
}

async function setupLoadSuite(baseUrl) {
  const k6Info = detectK6Binary();
  const baseObj = new URL(baseUrl);
  const sharedAgent =
    baseObj.protocol === "https:"
      ? new https.Agent({ keepAlive: true, maxSockets: 64, maxFreeSockets: 64 })
      : new http.Agent({ keepAlive: true, maxSockets: 64, maxFreeSockets: 64 });

  // Warm up primary App Router SSR & API handlers once before recording benchmark latencies
  await Promise.all(
    ["/", "/api/health", "/teachers", "/subjects", "/login"].map((p) =>
      singleHttpRequest(new URL(p, baseUrl), "GET", null, sharedAgent, 15000).catch(() => null)
    )
  );

  let k6SmokeSummary = null;
  if (k6Info.installed) {
    try {
      const k6Script = path.resolve(__dirname, "..", "scenarios", "core-endpoints.k6.js");
      const summaryOut = path.join(os.tmpdir(), `mentora-k6-${Date.now()}.json`);
      execFileSync(
        "k6",
        ["run", "--quiet", "--summary-export", summaryOut, k6Script],
        {
          timeout: 30000,
          env: {
            ...process.env,
            MENTORA_BASE_URL: baseUrl,
            K6_VUS: "10",
            K6_DURATION: "2s",
            K6_TARGET_PATH: "/api/health",
          },
          stdio: "ignore",
        }
      );
      if (fs.existsSync(summaryOut)) {
        k6SmokeSummary = JSON.parse(fs.readFileSync(summaryOut, "utf8"));
        fs.unlinkSync(summaryOut);
      }
    } catch {
      k6SmokeSummary = null;
    }
  }

  async function runScenario(sc) {
    const urlObj = new URL(sc.path, baseUrl);
    const total = Math.max(1, sc.totalRequests);
    const concurrency = Math.max(1, Math.min(sc.concurrency, total));
    const timeoutMs = Math.max(15000, Math.round((sc.thresholds?.p95Ms || 5000) * 2));

    const latencies = [];
    let failedRequests = 0;
    let totalBytes = 0;
    let nextIdx = 0;
    const statusMap = {};

    const wallStart = performance.now();

    async function worker() {
      while (true) {
        const myIdx = nextIdx++;
        if (myIdx >= total) break;
        const r = await singleHttpRequest(urlObj, sc.method, sc.body, sharedAgent, timeoutMs);
        latencies.push(r.latencyMs);
        totalBytes += r.bytes;
        const codeKey = r.status ? String(r.status) : "ERR";
        statusMap[codeKey] = (statusMap[codeKey] || 0) + 1;
        if (!r.ok || !sc.allowedStatuses.includes(r.status)) {
          failedRequests++;
        }
      }
    }

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);

    if (concurrency >= 250) {
      await new Promise((r) => setTimeout(r, 150));
    } else if (concurrency >= 50) {
      await new Promise((r) => setTimeout(r, 40));
    }

    const wallMs = Math.max(1, performance.now() - wallStart);
    latencies.sort((a, b) => a - b);

    const sum = latencies.reduce((acc, v) => acc + v, 0);
    const avgMs = Number((sum / latencies.length).toFixed(2));
    const medianMs = percentile(latencies, 50);
    const p90Ms = percentile(latencies, 90);
    const p95Ms = percentile(latencies, 95);
    const p99Ms = percentile(latencies, 99);
    const rps = Number(((total / wallMs) * 1000).toFixed(2));
    const throughputBytesPerSec = Math.round((totalBytes / wallMs) * 1000);
    const errorPct = Number(((failedRequests / total) * 100).toFixed(2));

    const meetsP95 = p95Ms <= sc.thresholds.p95Ms;
    const meetsAvg = avgMs <= sc.thresholds.avgMs;
    const meetsErr = errorPct <= sc.thresholds.maxErrorPct;
    const passed = meetsP95 && meetsAvg && meetsErr;

    const engineLabel = k6Info.installed
      ? `k6 CLI (${k6Info.version}) + HTTP Pool`
      : "Node HTTP Concurrency Engine (k6 script ready)";

    return {
      status: passed ? "PASS" : "FAIL",
      durationMs: Math.round(wallMs),
      metrics: {
        engine: engineLabel,
        concurrency: sc.concurrency,
        totalRequests: total,
        failedRequests,
        errorPct,
        avgMs,
        medianMs,
        p90Ms,
        p95Ms,
        p99Ms,
        rps,
        throughputBytesPerSec,
      },
      actualResult: `Statuses=${JSON.stringify(statusMap)} | Avg=${avgMs}ms, P95=${p95Ms}ms (SLA<=${sc.thresholds.p95Ms}ms), RPS=${rps}, Err=${errorPct}%`,
      error: passed
        ? ""
        : `SLA threshold exceeded (Avg=${avgMs}<=?${sc.thresholds.avgMs}, P95=${p95Ms}<=?${sc.thresholds.p95Ms}, Err=${errorPct}%<=?${sc.thresholds.maxErrorPct}%)`,
    };
  }

  return {
    k6Info,
    k6SmokeSummary,
    runScenario,
    teardown: () => sharedAgent.destroy(),
  };
}

module.exports = {
  setupLoadSuite,
};
