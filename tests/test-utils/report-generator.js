const fs = require("fs");
const path = require("path");
const os = require("os");
const { TESTS_ROOT, discoverAllTests, verifyExecutionCoverage } = require("./test-discovery");
const { generateAllExcelWorkbooks } = require("./excel-generator");

const REPORTS_DIR = path.join(TESTS_ROOT, "test-reports");
const CACHE_FILE = path.join(REPORTS_DIR, ".cache", "latest-run.json");

function computeStats(cases) {
  const counts = {
    total: cases.length,
    executed: 0,
    passed: 0,
    failed: 0,
    notTested: 0,
    needsReview: 0,
    confirmedVulnerabilities: 0,
    potentialRisks: 0,
  };

  for (const c of cases) {
    if (c.status === "PASS") counts.passed++;
    else if (c.status === "FAIL") counts.failed++;
    else if (c.status === "NEEDS REVIEW") counts.needsReview++;
    else counts.notTested++;

    if (c.status === "PASS" || c.status === "FAIL" || c.status === "NEEDS REVIEW") {
      counts.executed++;
    }
    if (c.confirmedVulnerability) counts.confirmedVulnerabilities++;
    if (c.potentialRisk) counts.potentialRisks++;
  }

  counts.passPct =
    counts.executed > 0 ? Number(((counts.passed / counts.executed) * 100).toFixed(2)) : 0;
  return counts;
}

function buildSecurityMarkdown(vulCases, meta) {
  const stats = computeStats(vulCases);
  const bySev = { Critical: [], High: [], Medium: [], Low: [], Informational: [] };
  for (const c of vulCases) {
    const key = bySev[c.severity] ? c.severity : "Medium";
    bySev[key].push(c);
  }

  const confirmed = vulCases.filter((c) => c.status === "FAIL" && c.confirmedVulnerability);
  const potential = vulCases.filter((c) => c.status === "NEEDS REVIEW" || c.potentialRisk);
  const notTested = vulCases.filter((c) => c.status === "NOT TESTED");
  const depFindings = meta.vulMeta?.dependencyFindings || [];

  const lines = [];
  lines.push("# MENTORA — Backend Vulnerability & Security Audit Report");
  lines.push("");
  lines.push(`**Generated:** ${meta.timestamp}  `);
  lines.push(`**Target Application:** \`c:\\Mentora\\web\` (\`${meta.baseUrl}\`)  `);
  lines.push(`**Backend Technology Stack:** ${meta.vulMeta?.backendStack || "Next.js 15 App Router (TypeScript) + Firebase Auth / Cloud Firestore / Firebase Storage / Next.js Edge Middleware + Razorpay/Stripe Webhooks"}  `);
  lines.push(`**Discovered Endpoints:** ${(meta.vulMeta?.endpoints || []).length} API route handler(s)`);
  lines.push("");
  lines.push("---");
  lines.push("");
  lines.push("## 1. Final Security Test Statistics");
  lines.push("");
  lines.push("| Metric | Count |");
  lines.push("| :--- | ---: |");
  lines.push(`| Total Security Test Cases | ${stats.total} |`);
  lines.push(`| Executed Security Cases | ${stats.executed} |`);
  lines.push(`| Passed Controls (` + "`PASS`" + `) | ${stats.passed} |`);
  lines.push(`| Failed Controls (` + "`FAIL`" + `) | ${stats.failed} |`);
  lines.push(`| Potential Risks / Review Needed (` + "`NEEDS REVIEW`" + `) | ${stats.needsReview} |`);
  lines.push(`| Not Tested (Live Infra Required - ` + "`NOT TESTED`" + `) | ${stats.notTested} |`);
  lines.push(`| Confirmed Vulnerabilities | ${stats.confirmedVulnerabilities} |`);
  lines.push(`| Pass Rate (Executed Cases) | ${stats.passPct}% |`);
  lines.push("");
  lines.push("## 2. Severity-Wise Breakdown");
  lines.push("");
  lines.push("| Severity | Total | Passed | Confirmed FAIL | Needs Review | Not Tested |");
  lines.push("| :--- | ---: | ---: | ---: | ---: | ---: |");
  for (const sev of ["Critical", "High", "Medium", "Low", "Informational"]) {
    const arr = bySev[sev];
    lines.push(
      `| ${sev} | ${arr.length} | ${arr.filter((x) => x.status === "PASS").length} | ${arr.filter((x) => x.status === "FAIL" && x.confirmedVulnerability).length} | ${arr.filter((x) => x.status === "NEEDS REVIEW").length} | ${arr.filter((x) => x.status === "NOT TESTED").length} |`
    );
  }
  lines.push("");
  lines.push("## 3. Confirmed Vulnerabilities");
  lines.push("");
  if (confirmed.length === 0) {
    lines.push("No confirmed Critical, High, Medium, or Low vulnerabilities failed automated verification in this run.");
  } else {
    lines.push("| ID | Severity | Title | Target | Evidence | Remediation |");
    lines.push("| :--- | :--- | :--- | :--- | :--- | :--- |");
    for (const f of confirmed) {
      lines.push(
        `| ${f.id} | ${f.severity} | ${f.title} | \`${f.target}\` | ${String(f.actualResult || "").replace(/\|/g, "/")} | ${String(f.remediation || "").replace(/\|/g, "/")} |`
      );
    }
  }
  lines.push("");
  lines.push("## 4. Potential Risks & Items Requiring Review");
  lines.push("");
  if (potential.length === 0) {
    lines.push("No additional potential risk warnings flagged.");
  } else {
    for (const p of potential.slice(0, 40)) {
      lines.push(`- **${p.id}** (${p.severity}) — *${p.title}* (\`${p.target}\`): ${p.actualResult}`);
    }
    if (potential.length > 40) {
      lines.push(`- _...and ${potential.length - 40} additional items listed in \`vulnerability-results.xlsx\`._`);
    }
  }
  lines.push("");
  lines.push("## 5. Security Tests Not Performed (Live Infrastructure Prerequisite)");
  lines.push("");
  if (notTested.length === 0) {
    lines.push("All security checks executed locally.");
  } else {
    for (const nt of notTested.slice(0, 35)) {
      lines.push(`- **${nt.id}** (${nt.severity}) — *${nt.title}*: ${nt.actualResult}`);
    }
    if (notTested.length > 35) {
      lines.push(`- _...and ${notTested.length - 35} additional live Firebase rule/account checks listed in \`consolidated-results.xlsx\` -> \`Not Tested Cases\`._`);
    }
  }
  lines.push("");
  lines.push("## 6. Dependency Audit Findings (`npm audit`)");
  lines.push("");
  if (depFindings.length === 0) {
    lines.push("No dependency audit data captured.");
  } else {
    lines.push("| Workspace | Package / Check | Severity | Status | Details |");
    lines.push("| :--- | :--- | :--- | :--- | :--- |");
    for (const d of depFindings.slice(0, 40)) {
      lines.push(`| ${d.workspace} | ${d.packageName} | ${d.severity} | ${d.status} | ${String(d.details).replace(/\|/g, "/")} |`);
    }
  }
  lines.push("");
  lines.push("## 7. Supporting Endpoint Inventory");
  lines.push("");
  lines.push("| Route | Methods | Auth Guard | Admin Guard |");
  lines.push("| :--- | :--- | :--- | :--- |");
  for (const ep of meta.vulMeta?.endpoints || []) {
    lines.push(`| \`${ep.route}\` | ${ep.methods.join(", ") || "dynamic"} | ${ep.hasAuthGuard ? "YES" : "PUBLIC"} | ${ep.hasAdminGuard ? "YES" : "NO"} |`);
  }
  lines.push("");
  lines.push("## 8. Remediation Recommendations");
  lines.push("");
  lines.push("1. Maintain strict HTTP security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and `Content-Security-Policy`) in `web/next.config.ts`.");
  lines.push("2. Configure Firebase Admin & client credentials (`web/.env.local`, `mobile/.env`, `android/app/google-services.json`) and deploy `firestore.rules` + `storage.rules` to `mentora-883e8` so live RBAC/IDOR token tests run continuously in staging.");
  lines.push("3. Run `npm audit`, Semgrep, Trivy, and Gitleaks in GitHub Actions (`.github/workflows/automated-testing.yml`) on every PR and push.");
  lines.push("");

  return lines.join("\n");
}

async function generateReportsFromRun(runData) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  const results = runData.results || [];
  const grouped = {
    all: results,
    selenium: results.filter((r) => r.category === "selenium"),
    vulnerability: results.filter((r) => r.category === "vulnerability"),
    appium: results.filter((r) => r.category === "appium"),
    load: results.filter((r) => r.category === "load"),
  };

  const meta = {
    timestamp: runData.timestamp || new Date().toISOString(),
    baseUrl: runData.baseUrl || "http://127.0.0.1:3199",
    os: `${os.type()} ${os.release()}`,
    nodeVersion: process.version,
    discoveredTotal: runData.discoveredTotal ?? results.length,
    duplicateIdCount: runData.duplicateIdCount ?? 0,
    durations: runData.durations || {},
    seleniumInfo: runData.seleniumInfo || {},
    appiumInfo: runData.appiumInfo || {},
    vulMeta: runData.vulMeta || {},
  };

  const mdContent = buildSecurityMarkdown(grouped.vulnerability, meta);
  fs.writeFileSync(path.join(REPORTS_DIR, "security-test-case-results.md"), mdContent, "utf8");

  await generateAllExcelWorkbooks(REPORTS_DIR, grouped, meta);

  return {
    reportsDir: REPORTS_DIR,
    files: [
      "selenium-results.xlsx",
      "vulnerability-results.xlsx",
      "appium-results.xlsx",
      "load-test-results.xlsx",
      "consolidated-results.xlsx",
      "security-test-case-results.md",
    ],
  };
}

if (require.main === module) {
  if (!fs.existsSync(CACHE_FILE)) {
    console.error(`No cached run found at ${CACHE_FILE}. Run 'npm test' first.`);
    process.exit(1);
  }
  const raw = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
  const discovery = discoverAllTests();
  const coverage = verifyExecutionCoverage(discovery.allCases, raw.results || []);
  generateReportsFromRun(raw)
    .then((out) => {
      console.log(`Generated ${out.files.length} reports in ${out.reportsDir}. Missing cases: ${coverage.missingTests.length}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = {
  REPORTS_DIR,
  CACHE_FILE,
  computeStats,
  generateReportsFromRun,
};
