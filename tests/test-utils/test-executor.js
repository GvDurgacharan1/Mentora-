const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { REPO_ROOT, TESTS_ROOT, discoverAllTests, verifyExecutionCoverage } = require("./test-discovery");
const { CACHE_FILE, generateReportsFromRun } = require("./report-generator");
const { printSummary } = require("./test-summary");

const SELENIUM_LIFECYCLE = path.join(TESTS_ROOT, "selenium-tests", "utils", "selenium-runner.js");
const VULN_DISCOVERY = path.join(TESTS_ROOT, "vulnerability-tests", "tests", "backend-inspector.js");
const APPIUM_LIFECYCLE = path.join(TESTS_ROOT, "appium-tests", "utils", "appium-runner.js");
const LOAD_LIFECYCLE = path.join(TESTS_ROOT, "load-tests", "utils", "load-runner.js");

function parseArgs(argv) {
  const args = {
    category: null,
    baseUrl: process.env.MENTORA_BASE_URL || "http://127.0.0.1:3199",
    noServer: false,
    failOnError: true,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--category" && argv[i + 1]) {
      args.category = argv[++i];
    } else if (a === "--base-url" && argv[i + 1]) {
      args.baseUrl = argv[++i];
    } else if (a === "--no-server") {
      args.noServer = true;
    } else if (a === "--no-fail") {
      args.failOnError = false;
    }
  }
  return args;
}

async function isServerAlive(baseUrl) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${baseUrl}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureMentoraServer(baseUrl, noServer) {
  if (await isServerAlive(baseUrl)) {
    return { startedByUs: false, proc: null };
  }
  if (noServer) {
    throw new Error(`Target server ${baseUrl} is not reachable and --no-server was specified.`);
  }

  const webDir = path.join(REPO_ROOT, "web");
  const buildIdPath = path.join(webDir, ".next", "BUILD_ID");
  if (!fs.existsSync(buildIdPath)) {
    throw new Error(
      `Next.js production build missing at ${buildIdPath}. Run 'npm run build' in ${webDir} first.`
    );
  }

  const urlObj = new URL(baseUrl);
  const port = urlObj.port || "3199";
  console.log(`Starting Mentora production server at ${baseUrl} (port ${port})...`);

  const nextBin = path.join(webDir, "node_modules", "next", "dist", "bin", "next");
  const proc = spawn(process.execPath, [nextBin, "start", "-p", port, "-H", urlObj.hostname], {
    cwd: webDir,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, NODE_ENV: "production" },
  });

  let stderrBuf = "";
  proc.stderr.on("data", (chunk) => {
    stderrBuf += chunk.toString();
  });

  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Mentora server exited early (${proc.exitCode}): ${stderrBuf}`);
    }
    if (await isServerAlive(baseUrl)) {
      console.log(`Mentora server ready at ${baseUrl}.`);
      return { startedByUs: true, proc };
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  proc.kill("SIGTERM");
  throw new Error(`Timed out waiting for Mentora server at ${baseUrl}. ${stderrBuf}`);
}

async function stopMentoraServer(serverHandle) {
  if (!serverHandle?.startedByUs || !serverHandle.proc) return;
  try {
    serverHandle.proc.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 500));
    if (!serverHandle.proc.killed) {
      serverHandle.proc.kill("SIGKILL");
    }
  } catch {
    // Ignore cleanup errors
  }
}

function safeRequire(filePath) {
  if (fs.existsSync(filePath)) {
    return require(filePath);
  }
  return null;
}

async function runCategoryCases(categoryKey, cases, ctx) {
  const startedAt = Date.now();
  const results = [];

  for (let i = 0; i < cases.length; i++) {
    const tc = cases[i];
    const t0 = Date.now();
    try {
      const outcome = await tc.execute(ctx);
      const durationMs = outcome.durationMs ?? Date.now() - t0;

      if (outcome.status === "FAIL" && categoryKey === "selenium" && ctx.selenium?.captureFailureScreenshot && !outcome.screenshotPath) {
        outcome.screenshotPath = await ctx.selenium.captureFailureScreenshot(tc.id).catch(() => "");
      }

      results.push({
        id: tc.id,
        category: tc.category,
        subCategory: tc.subCategory,
        title: tc.title,
        target: tc.target,
        severity: tc.severity || "Informational",
        cwe: tc.cwe || tc.owasp || "",
        remediation: tc.remediation || outcome.remediation || "",
        concurrency: tc.concurrency,
        thresholds: tc.thresholds,
        deviceLabel: tc.deviceLabel,
        expectedResult: outcome.expectedResult || tc.expectedResult || "",
        actualResult: outcome.actualResult || "",
        error: outcome.error || "",
        status: outcome.status || "NEEDS REVIEW",
        durationMs,
        screenshotPath: outcome.screenshotPath || "",
        confirmedVulnerability: Boolean(outcome.confirmedVulnerability),
        potentialRisk: Boolean(outcome.potentialRisk),
        metrics: outcome.metrics || null,
      });
    } catch (err) {
      const durationMs = Date.now() - t0;
      let screenshotPath = "";
      if (categoryKey === "selenium" && ctx.selenium?.captureFailureScreenshot) {
        screenshotPath = await ctx.selenium.captureFailureScreenshot(tc.id).catch(() => "");
      }
      results.push({
        id: tc.id,
        category: tc.category,
        subCategory: tc.subCategory,
        title: tc.title,
        target: tc.target,
        severity: tc.severity || "High",
        cwe: tc.cwe || "",
        remediation: tc.remediation || "",
        concurrency: tc.concurrency,
        thresholds: tc.thresholds,
        expectedResult: tc.expectedResult || "",
        actualResult: err instanceof Error ? err.message : String(err),
        error: err instanceof Error ? err.stack || err.message : String(err),
        status: "FAIL",
        durationMs,
        screenshotPath,
        confirmedVulnerability: categoryKey === "vulnerability",
        potentialRisk: false,
        metrics: null,
      });
    }

    if ((i + 1) % 75 === 0 || i + 1 === cases.length) {
      console.log(`[${categoryKey.toUpperCase()}] Progress: ${i + 1}/${cases.length} cases`);
    }
  }

  return {
    results,
    elapsedMs: Date.now() - startedAt,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const discovery = discoverAllTests(args.category);

  if (discovery.totals.validationErrors.length > 0) {
    console.error("Discovery validation errors found:");
    discovery.totals.validationErrors.forEach((e) => console.error(` - ${e}`));
    process.exit(1);
  }

  let serverHandle = { startedByUs: false, proc: null };
  const needsWebServer = !args.category || ["selenium", "vulnerability", "load"].includes(args.category);

  const durations = {};
  const ctx = {
    baseUrl: args.baseUrl,
    repoRoot: REPO_ROOT,
    testsRoot: TESTS_ROOT,
    selenium: null,
    seleniumInfo: {},
    vulMeta: {},
    appiumInfo: {},
    loadRunner: null,
  };

  let collectedResults = [];

  // Preserve previously cached categories if running a single category
  if (args.category && fs.existsSync(CACHE_FILE)) {
    try {
      const prev = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
      if (Array.isArray(prev.results)) {
        collectedResults = prev.results.filter((r) => r.category !== args.category);
      }
      Object.assign(durations, prev.durations || {});
      if (args.category !== "selenium") ctx.seleniumInfo = prev.seleniumInfo || {};
      if (args.category !== "vulnerability") ctx.vulMeta = prev.vulMeta || {};
      if (args.category !== "appium") ctx.appiumInfo = prev.appiumInfo || {};
    } catch {
      collectedResults = [];
    }
  }

  const selMod = safeRequire(SELENIUM_LIFECYCLE);
  const vulMod = safeRequire(VULN_DISCOVERY);
  const appMod = safeRequire(APPIUM_LIFECYCLE);
  const loadMod = safeRequire(LOAD_LIFECYCLE);

  try {
    if (needsWebServer) {
      serverHandle = await ensureMentoraServer(args.baseUrl, args.noServer);
    }

    for (const [catKey, catGroup] of Object.entries(discovery.byCategory)) {
      console.log(`\n>>> Starting category: ${catGroup.label} (${catGroup.cases.length} cases)`);

      if (catKey === "selenium" && selMod?.setupSeleniumSuite) {
        ctx.selenium = await selMod.setupSeleniumSuite(args.baseUrl);
        ctx.seleniumInfo = ctx.selenium.info;
      } else if (catKey === "vulnerability" && vulMod?.inspectBackendArchitecture) {
        ctx.vulMeta = await vulMod.inspectBackendArchitecture(REPO_ROOT, args.baseUrl);
      } else if (catKey === "appium" && appMod?.setupAppiumSuite) {
        ctx.appium = await appMod.setupAppiumSuite(REPO_ROOT, args.baseUrl);
        ctx.appiumInfo = ctx.appium.info;
      } else if (catKey === "load" && loadMod?.setupLoadSuite) {
        ctx.loadRunner = await loadMod.setupLoadSuite(args.baseUrl);
      }

      const run = await runCategoryCases(catKey, catGroup.cases, ctx);
      collectedResults.push(...run.results);
      durations[`${catKey}Ms`] = run.elapsedMs;

      if (catKey === "selenium" && ctx.selenium?.teardown) {
        await ctx.selenium.teardown();
        ctx.selenium = null;
      } else if (catKey === "appium" && ctx.appium?.teardown) {
        await ctx.appium.teardown();
        ctx.appium = null;
      } else if (catKey === "load" && ctx.loadRunner?.teardown) {
        ctx.loadRunner.teardown();
        ctx.loadRunner = null;
      }
    }
  } finally {
    if (ctx.selenium?.teardown) await ctx.selenium.teardown().catch(() => {});
    if (ctx.appium?.teardown) await ctx.appium.teardown().catch(() => {});
    await stopMentoraServer(serverHandle);
  }

  const coverage = verifyExecutionCoverage(
    args.category ? discovery.byCategory[args.category].cases : discovery.allCases,
    args.category ? collectedResults.filter((r) => r.category === args.category) : collectedResults
  );

  const totalAcrossAll = args.category ? discoverAllTests().totals.discovered : discovery.totals.discovered;
  const runData = {
    timestamp: new Date().toISOString(),
    baseUrl: args.baseUrl,
    discoveredTotal: totalAcrossAll,
    duplicateIdCount: discovery.totals.duplicateIdCount,
    coverage,
    durations,
    seleniumInfo: ctx.seleniumInfo,
    vulMeta: ctx.vulMeta,
    appiumInfo: ctx.appiumInfo,
    results: collectedResults,
  };

  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(runData, null, 2), "utf8");

  await generateReportsFromRun(runData);
  printSummary(runData);

  if (coverage.missingTests.length > 0) {
    console.error(`ERROR: ${coverage.missingTests.length} discovered tests were not executed/recorded!`);
    process.exitCode = 1;
  }

  const relevantResults = args.category
    ? collectedResults.filter((r) => r.category === args.category)
    : collectedResults;
  const hasFailures = relevantResults.some((r) => r.status === "FAIL");
  if (args.failOnError && hasFailures) {
    console.error("Exiting non-zero because one or more test cases / security gates FAILED.");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Test executor fatal error:", err);
  process.exit(1);
});
