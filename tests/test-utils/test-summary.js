const fs = require("fs");
const path = require("path");
const { CACHE_FILE, computeStats } = require("./report-generator");

function formatCategoryTable(results) {
  const categories = [
    ["selenium", "Selenium"],
    ["vulnerability", "Vulnerability"],
    ["appium", "Appium"],
    ["load", "Load Testing"],
  ];

  const rows = [];
  for (const [key, label] of categories) {
    const items = results.filter((r) => r.category === key);
    const s = computeStats(items);
    rows.push({
      category: label,
      ...s,
    });
  }
  return rows;
}

function printSummary(runData) {
  const results = runData.results || [];
  const overall = computeStats(results);
  const rows = formatCategoryTable(results);

  console.log("\n=================================================================");
  console.log("               MENTORA AUTOMATED TEST SUMMARY");
  console.log("=================================================================");
  console.log(`Discovered Total      : ${runData.discoveredTotal ?? results.length}`);
  console.log(`Executed Total        : ${overall.executed}`);
  console.log(`Passed                : ${overall.passed}`);
  console.log(`Failed                : ${overall.failed}`);
  console.log(`Not Tested            : ${overall.notTested}`);
  console.log(`Needs Review          : ${overall.needsReview}`);
  console.log(`Pass Rate (Executed)  : ${overall.passPct}%`);
  console.log(`Confirmed Vulns       : ${overall.confirmedVulnerabilities}`);
  console.log(`Potential Risks       : ${overall.potentialRisks}`);
  console.log("-----------------------------------------------------------------");
  console.log(
    "Category       | Total | Exec | Pass | Fail | NotTst | Review | Pass%"
  );
  console.log("-----------------------------------------------------------------");
  for (const r of rows) {
    console.log(
      `${r.category.padEnd(14)} | ${String(r.total).padStart(5)} | ${String(r.executed).padStart(4)} | ${String(r.passed).padStart(4)} | ${String(r.failed).padStart(4)} | ${String(r.notTested).padStart(6)} | ${String(r.needsReview).padStart(6)} | ${String(r.passPct).padStart(5)}%`
    );
  }
  console.log("=================================================================\n");
}

if (require.main === module) {
  if (!fs.existsSync(CACHE_FILE)) {
    console.error(`No run cache at ${CACHE_FILE}`);
    process.exit(1);
  }
  const runData = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
  printSummary(runData);
  if (process.argv.includes("--strict")) {
    const results = runData.results || [];
    const criticalConfirmed = results.filter(
      (r) => r.category === "vulnerability" && r.confirmedVulnerability && r.severity === "Critical"
    ).length;
    const anyFailures = results.some((r) => r.status === "FAIL");
    if (criticalConfirmed > 0 || anyFailures) {
      console.error(
        `Quality/Security Gate FAILED (Failed Cases: ${results.filter((r) => r.status === "FAIL").length}, Confirmed Critical Vulns: ${criticalConfirmed}).`
      );
      process.exit(1);
    }
  }
}

module.exports = {
  printSummary,
  formatCategoryTable,
};
