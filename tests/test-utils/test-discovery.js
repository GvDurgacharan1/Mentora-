const fs = require("fs");
const path = require("path");

const TESTS_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(TESTS_ROOT, "..");

const CATEGORY_CONFIG = {
  selenium: {
    label: "Selenium",
    dir: path.join(TESTS_ROOT, "selenium-tests", "tests"),
    minCount: 300,
    expectedPrefix: "SEL-",
  },
  vulnerability: {
    label: "Vulnerability",
    dir: path.join(TESTS_ROOT, "vulnerability-tests"),
    minCount: 300,
    expectedPrefix: "VULN-",
  },
  appium: {
    label: "Appium",
    dir: path.join(TESTS_ROOT, "appium-tests", "tests"),
    minCount: 300,
    expectedPrefix: "APP-",
  },
  load: {
    label: "Load Testing",
    dir: path.join(TESTS_ROOT, "load-tests", "tests"),
    minCount: 300,
    expectedPrefix: "LOAD-",
  },
};

function walkJsFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkJsFiles(full));
    } else if (
      entry.isFile() &&
      entry.name.endsWith(".js") &&
      !entry.name.startsWith("_") &&
      !entry.name.includes(".helper.")
    ) {
      files.push(full);
    }
  }
  return files.sort();
}

function loadCategoryTests(categoryKey) {
  const cfg = CATEGORY_CONFIG[categoryKey];
  if (!cfg) {
    throw new Error(`Unknown test category: ${categoryKey}`);
  }

  const discoveredFiles = walkJsFiles(cfg.dir);
  const cases = [];

  for (const filePath of discoveredFiles) {
    delete require.cache[require.resolve(filePath)];
    const mod = require(filePath);
    let suiteCases = [];

    if (typeof mod.registerTests === "function") {
      suiteCases = mod.registerTests();
    } else if (typeof mod.getTests === "function") {
      suiteCases = mod.getTests();
    } else if (Array.isArray(mod.tests)) {
      suiteCases = mod.tests;
    }

    if (!Array.isArray(suiteCases) || suiteCases.length === 0) {
      continue;
    }

    const relFile = path.relative(TESTS_ROOT, filePath).replace(/\\/g, "/");
    for (const tc of suiteCases) {
      cases.push({
        ...tc,
        category: categoryKey,
        file: tc.file || relFile,
        severity: tc.severity || "Informational",
      });
    }
  }

  return {
    category: categoryKey,
    label: cfg.label,
    minCount: cfg.minCount,
    discoveredFiles: discoveredFiles.map((f) => path.relative(TESTS_ROOT, f).replace(/\\/g, "/")),
    cases,
  };
}

function discoverAllTests(filterCategory = null) {
  const keys = filterCategory ? [filterCategory] : Object.keys(CATEGORY_CONFIG);
  const byCategory = {};
  const allCases = [];
  const idMap = new Map();
  const duplicateIds = [];
  const validationErrors = [];

  for (const key of keys) {
    const loaded = loadCategoryTests(key);
    byCategory[key] = loaded;

    for (const tc of loaded.cases) {
      if (!tc.id || typeof tc.id !== "string") {
        validationErrors.push(`Missing test ID in ${tc.file}: ${tc.title}`);
        continue;
      }
      if (!tc.title || typeof tc.execute !== "function") {
        validationErrors.push(`Malformed test case ${tc.id} in ${tc.file}: requires title and execute()`);
      }
      if (idMap.has(tc.id)) {
        duplicateIds.push({
          id: tc.id,
          firstFile: idMap.get(tc.id),
          duplicateFile: tc.file,
        });
      } else {
        idMap.set(tc.id, tc.file);
      }
      allCases.push(tc);
    }

    if (loaded.cases.length < loaded.minCount) {
      validationErrors.push(
        `Category '${key}' registered ${loaded.cases.length} cases, below minimum ${loaded.minCount}.`
      );
    }
  }

  if (duplicateIds.length > 0) {
    validationErrors.push(
      `Detected ${duplicateIds.length} duplicate Test Case ID(s): ${duplicateIds
        .slice(0, 10)
        .map((d) => d.id)
        .join(", ")}`
    );
  }

  const totals = {
    discovered: allCases.length,
    byCategory: Object.fromEntries(
      Object.entries(byCategory).map(([k, v]) => [k, v.cases.length])
    ),
    minimumRequired: filterCategory ? CATEGORY_CONFIG[filterCategory].minCount : 1200,
    duplicateIdCount: duplicateIds.length,
    validationErrors,
  };

  return {
    repoRoot: REPO_ROOT,
    testsRoot: TESTS_ROOT,
    byCategory,
    allCases,
    duplicateIds,
    totals,
  };
}

function verifyExecutionCoverage(discoveredCases, results) {
  const executedIds = new Set(results.map((r) => r.id));
  const missingTests = discoveredCases.filter((tc) => !executedIds.has(tc.id)).map((tc) => tc.id);
  const unexecutedTests = results
    .filter((r) => r.status === "NOT TESTED")
    .map((r) => ({ id: r.id, category: r.category, title: r.title, reason: r.actualResult }));

  return {
    discoveredCount: discoveredCases.length,
    recordedCount: results.length,
    missingTests,
    unexecutedTests,
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const catArgIdx = args.indexOf("--category");
  const filterCat = catArgIdx >= 0 ? args[catArgIdx + 1] : null;
  const discovery = discoverAllTests(filterCat);

  console.log("=== MENTORA Automated Test Discovery ===");
  for (const [k, v] of Object.entries(discovery.byCategory)) {
    console.log(
      `- ${v.label.padEnd(14)}: ${String(v.cases.length).padStart(4)} cases (min ${v.minCount}) across ${v.discoveredFiles.length} file(s)`
    );
  }
  console.log(`- TOTAL         : ${String(discovery.totals.discovered).padStart(4)} cases (min ${discovery.totals.minimumRequired})`);
  console.log(`- Duplicate IDs : ${discovery.totals.duplicateIdCount}`);

  if (discovery.totals.validationErrors.length > 0) {
    console.error("Discovery Validation Errors:");
    for (const err of discovery.totals.validationErrors) {
      console.error(`  * ${err}`);
    }
    process.exitCode = 1;
  } else {
    console.log("Discovery validation PASSED.");
  }
}

module.exports = {
  TESTS_ROOT,
  REPO_ROOT,
  CATEGORY_CONFIG,
  discoverAllTests,
  verifyExecutionCoverage,
};
