const path = require("path");
const ExcelJS = require("exceljs");

const COLORS = {
  navyDark: "0F172A",
  navyHeader: "1E3A8A",
  royalBlue: "2563EB",
  white: "FFFFFF",
  zebra: "F8FAFC",
  border: "CBD5E1",
  passBg: "DCFCE7",
  passFg: "166534",
  failBg: "FEE2E2",
  failFg: "991B1B",
  notTestedBg: "F1F5F9",
  notTestedFg: "475569",
  reviewBg: "FEF3C7",
  reviewFg: "92400E",
  criticalBg: "7F1D1D",
  criticalFg: "FFFFFF",
  highBg: "FEE2E2",
  highFg: "991B1B",
  medBg: "FEF3C7",
  medFg: "92400E",
  lowBg: "DBEAFE",
  lowFg: "1E40AF",
};

function applyBorder(cell) {
  cell.border = {
    top: { style: "thin", color: { argb: COLORS.border } },
    left: { style: "thin", color: { argb: COLORS.border } },
    bottom: { style: "thin", color: { argb: COLORS.border } },
    right: { style: "thin", color: { argb: COLORS.border } },
  };
}

function styleTableHeader(row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyHeader } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    applyBorder(cell);
  });
}

function styleStatusCell(cell, status) {
  const s = String(status || "").toUpperCase();
  if (s === "PASS") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.passBg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.passFg } };
  } else if (s === "FAIL" || s === "YES") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.failBg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.failFg } };
  } else if (s === "NEEDS REVIEW") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.reviewBg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.reviewFg } };
  } else {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.notTestedBg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.notTestedFg } };
  }
}

function styleSeverityCell(cell, severity) {
  const sev = String(severity || "");
  if (sev === "Critical") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.criticalBg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.criticalFg } };
  } else if (sev === "High") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.highBg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.highFg } };
  } else if (sev === "Medium") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.medBg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.medFg } };
  } else if (sev === "Low") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.lowBg } };
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.lowFg } };
  }
}

function finalizeSheet(sheet, widths, statusColIndex = null, severityColIndex = null, headerRowIdx = 1) {
  sheet.views = [{ state: "frozen", ySplit: headerRowIdx }];
  if (sheet.rowCount >= headerRowIdx) {
    const colCount = widths.length;
    sheet.autoFilter = {
      from: { row: headerRowIdx, column: 1 },
      to: { row: Math.max(headerRowIdx, sheet.rowCount), column: colCount },
    };
  }
  widths.forEach((w, idx) => {
    sheet.getColumn(idx + 1).width = w;
  });

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === headerRowIdx) {
      styleTableHeader(row);
      return;
    }
    if (rowNumber < headerRowIdx) return;
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      if (!cell.font) {
        cell.font = { name: "Calibri", size: 10 };
      }
      if (rowNumber % 2 === 1 && (!cell.fill || cell.fill.type !== "pattern")) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.zebra } };
      }
      cell.alignment = {
        vertical: "middle",
        horizontal: colNumber === 1 ? "center" : "left",
        wrapText: true,
      };
      applyBorder(cell);
      if (statusColIndex && colNumber === statusColIndex) {
        styleStatusCell(cell, cell.value);
        cell.alignment = { vertical: "middle", horizontal: "center" };
      }
      if (severityColIndex && colNumber === severityColIndex) {
        styleSeverityCell(cell, cell.value);
        cell.alignment = { vertical: "middle", horizontal: "center" };
      }
    });
  });
}

function addSummaryTable(sheet, title, subtitle, rows) {
  sheet.mergeCells("A1:C1");
  const titleCell = sheet.getCell("A1");
  titleCell.value = title;
  titleCell.font = { name: "Calibri", size: 14, bold: true, color: { argb: COLORS.white } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyDark } };
  titleCell.alignment = { vertical: "middle", horizontal: "left" };
  sheet.getRow(1).height = 28;

  sheet.mergeCells("A2:C2");
  const subCell = sheet.getCell("A2");
  subCell.value = subtitle;
  subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "475569" } };
  sheet.getRow(2).height = 20;

  const header = sheet.getRow(4);
  header.values = ["Metric", "Value", "Notes / Formula Scope"];
  styleTableHeader(header);

  let rowIdx = 5;
  for (const r of rows) {
    const row = sheet.getRow(rowIdx);
    row.getCell(1).value = r.metric;
    row.getCell(2).value = r.formula ? { formula: r.formula } : r.value;
    if (r.numFmt) row.getCell(2).numFmt = r.numFmt;
    row.getCell(3).value = r.note || "";
    row.height = 21;
    row.getCell(1).font = { name: "Calibri", size: 10, bold: true };
    row.getCell(2).font = { name: "Calibri", size: 10, bold: true, color: { argb: COLORS.navyHeader } };
    row.getCell(2).alignment = { vertical: "middle", horizontal: "right" };
    row.getCell(3).font = { name: "Calibri", size: 10, color: { argb: "475569" } };
    for (let c = 1; c <= 3; c++) applyBorder(row.getCell(c));
    rowIdx++;
  }

  sheet.getColumn(1).width = 36;
  sheet.getColumn(2).width = 22;
  sheet.getColumn(3).width = 62;
  sheet.views = [{ state: "frozen", ySplit: 4 }];
}

function populateSeleniumSheet(sheet, cases) {
  sheet.addRow([
    "Test ID",
    "Module",
    "Test Case Title",
    "Target Route / Element",
    "Status",
    "Duration (ms)",
    "Expected Result",
    "Actual / Evidence",
    "Error Details",
    "Screenshot Path",
  ]);
  for (const r of cases) {
    sheet.addRow([
      r.id,
      r.subCategory || "General",
      r.title,
      r.target || "",
      r.status,
      Number(r.durationMs || 0),
      r.expectedResult || "",
      r.actualResult || "",
      r.error || "",
      r.screenshotPath || "",
    ]);
  }
  finalizeSheet(sheet, [14, 22, 40, 32, 15, 14, 34, 42, 34, 36], 5, null, 1);
}

function populateVulnerabilitySheet(sheet, cases) {
  sheet.addRow([
    "Test ID",
    "Security Category",
    "Test Case Title",
    "Target Endpoint / Artifact",
    "Severity",
    "OWASP / CWE",
    "Status",
    "Confirmed Vuln",
    "Potential Risk",
    "Duration (ms)",
    "Evidence & Observations",
    "Remediation Guidance",
  ]);
  for (const r of cases) {
    sheet.addRow([
      r.id,
      r.subCategory || "API Security",
      r.title,
      r.target || "",
      r.severity || "Medium",
      r.cwe || r.owasp || "OWASP Top 10",
      r.status,
      r.confirmedVulnerability ? "YES" : "NO",
      r.potentialRisk ? "YES" : "NO",
      Number(r.durationMs || 0),
      r.actualResult || "",
      r.remediation || "",
    ]);
  }
  finalizeSheet(sheet, [14, 24, 40, 34, 15, 22, 16, 15, 15, 13, 48, 42], 7, 5, 1);
}

function populateAppiumSheet(sheet, cases) {
  sheet.addRow([
    "Test ID",
    "Module",
    "Test Case Title",
    "Mobile Screen / Selector",
    "Status",
    "Duration (ms)",
    "Device / Driver Target",
    "Expected Behavior",
    "Actual / Evidence",
    "Screenshot Path",
  ]);
  for (const r of cases) {
    sheet.addRow([
      r.id,
      r.subCategory || "Mobile",
      r.title,
      r.target || "",
      r.status,
      Number(r.durationMs || 0),
      r.deviceLabel || "Android Emulator / Chrome Mobile",
      r.expectedResult || "",
      r.actualResult || "",
      r.screenshotPath || "",
    ]);
  }
  finalizeSheet(sheet, [14, 22, 40, 34, 16, 14, 26, 34, 48, 34], 5, null, 1);
}

function populateLoadSheet(sheet, cases) {
  sheet.addRow([
    "Test ID",
    "Scenario Type",
    "Test Case Title",
    "Target Endpoint",
    "VUs",
    "Engine",
    "Status",
    "Avg (ms)",
    "Median (ms)",
    "P90 (ms)",
    "P95 (ms)",
    "P99 (ms)",
    "RPS",
    "Total Req",
    "Failed Req",
    "Error %",
    "SLA P95 (ms)",
    "SLA Err %",
  ]);
  for (const r of cases) {
    const m = r.metrics || {};
    sheet.addRow([
      r.id,
      r.subCategory || "Load",
      r.title,
      r.target || "/",
      Number(m.concurrency ?? r.concurrency ?? 1),
      m.engine || "k6 / Node HTTP",
      r.status,
      Number(m.avgMs ?? 0),
      Number(m.medianMs ?? 0),
      Number(m.p90Ms ?? 0),
      Number(m.p95Ms ?? 0),
      Number(m.p99Ms ?? 0),
      Number(m.rps ?? 0),
      Number(m.totalRequests ?? 0),
      Number(m.failedRequests ?? 0),
      Number(m.errorPct ?? 0),
      Number(r.thresholds?.p95Ms ?? 1500),
      Number(r.thresholds?.maxErrorPct ?? 2),
    ]);
  }
  finalizeSheet(
    sheet,
    [14, 20, 38, 28, 8, 24, 15, 11, 12, 11, 11, 11, 11, 11, 11, 10, 14, 12],
    7,
    null,
    1
  );
}

async function generateSeleniumWorkbook(outPath, cases, meta) {
  const wb = new ExcelJS.Workbook();
  const maxRow = Math.max(2, cases.length + 1);

  const summary = wb.addWorksheet("Test Summary");
  addSummaryTable(
    summary,
    "MENTORA — Selenium Web Frontend Test Report",
    `Generated: ${meta.timestamp} | Base URL: ${meta.baseUrl}`,
    [
      { metric: "Discovered & Registered Cases", formula: `COUNTA('Selenium Test Cases'!A2:A${maxRow})`, note: "Total registered Selenium cases (target >= 300)" },
      { metric: "Executed Cases", formula: "B7+B8+B10", note: "PASS + FAIL + NEEDS REVIEW" },
      { metric: "Passed", formula: `COUNTIF('Selenium Test Cases'!E2:E${maxRow},"PASS")` },
      { metric: "Failed", formula: `COUNTIF('Selenium Test Cases'!E2:E${maxRow},"FAIL")` },
      { metric: "Not Tested", formula: `COUNTIF('Selenium Test Cases'!E2:E${maxRow},"NOT TESTED")` },
      { metric: "Needs Review", formula: `COUNTIF('Selenium Test Cases'!E2:E${maxRow},"NEEDS REVIEW")` },
      { metric: "Pass Percentage (Executed)", formula: "IF(B6>0,B7/B6,0)", numFmt: "0.00%", note: "Passed / Executed" },
      { metric: "Average Case Duration (ms)", formula: `IFERROR(AVERAGE('Selenium Test Cases'!F2:F${maxRow}),0)`, numFmt: "0.0" },
    ]
  );

  const allSheet = wb.addWorksheet("Selenium Test Cases");
  populateSeleniumSheet(allSheet, cases);

  const failedSheet = wb.addWorksheet("Failed Tests");
  failedSheet.addRow(["Test ID", "Module", "Test Name", "Target", "Error Details", "Screenshot Path", "Duration (ms)"]);
  const failed = cases.filter((c) => c.status === "FAIL");
  if (failed.length === 0) {
    failedSheet.addRow(["NONE", "All", "No Selenium test failures recorded in this run", "-", "-", "-", 0]);
  } else {
    for (const f of failed) {
      failedSheet.addRow([f.id, f.subCategory, f.title, f.target, f.error || f.actualResult, f.screenshotPath || "", f.durationMs || 0]);
    }
  }
  finalizeSheet(failedSheet, [14, 20, 38, 30, 48, 38, 14]);

  const execSheet = wb.addWorksheet("Execution Details");
  execSheet.addRow(["Property", "Value"]);
  const details = [
    ["Framework", "Selenium WebDriver (JavaScript) + Headless Chrome"],
    ["Target Base URL", meta.baseUrl],
    ["Browser Availability", meta.seleniumInfo?.available ? `ChromeDriver Ready (${meta.seleniumInfo.browserVersion || "Chrome"})` : `Unavailable: ${meta.seleniumInfo?.reason || "Check ChromeDriver"}`],
    ["Host OS", meta.os],
    ["Node.js Version", meta.nodeVersion],
    ["Execution Timestamp", meta.timestamp],
    ["Total Registered Cases", cases.length],
    ["Suite Wall Duration (ms)", meta.durations?.seleniumMs || 0],
  ];
  for (const row of details) execSheet.addRow(row);
  finalizeSheet(execSheet, [32, 68]);

  await wb.xlsx.writeFile(outPath);
}

async function generateVulnerabilityWorkbook(outPath, cases, meta) {
  const wb = new ExcelJS.Workbook();
  const maxRow = Math.max(2, cases.length + 1);

  const summary = wb.addWorksheet("Security Summary");
  addSummaryTable(
    summary,
    "MENTORA — Backend Vulnerability & Security Audit Report",
    `Generated: ${meta.timestamp} | Stack: ${meta.vulMeta?.backendStack || "Next.js 15 App Router + Firebase"}`,
    [
      { metric: "Total Security Test Cases", formula: `COUNTA('Security Test Cases'!A2:A${maxRow})`, note: "Target >= 300" },
      { metric: "Executed Cases", formula: "B7+B8+B10" },
      { metric: "Passed Controls", formula: `COUNTIF('Security Test Cases'!G2:G${maxRow},"PASS")` },
      { metric: "Failed Controls", formula: `COUNTIF('Security Test Cases'!G2:G${maxRow},"FAIL")` },
      { metric: "Not Tested (Live Infra Pending)", formula: `COUNTIF('Security Test Cases'!G2:G${maxRow},"NOT TESTED")` },
      { metric: "Needs Review", formula: `COUNTIF('Security Test Cases'!G2:G${maxRow},"NEEDS REVIEW")` },
      { metric: "Confirmed Vulnerabilities", formula: `COUNTIF('Security Test Cases'!H2:H${maxRow},"YES")`, note: "Confirmed exploitable or broken control findings" },
      { metric: "Potential Risks", formula: `COUNTIF('Security Test Cases'!I2:I${maxRow},"YES")`, note: "Hardening recommendations / live tests pending" },
      { metric: "Confirmed Critical Findings", formula: `COUNTIFS('Security Test Cases'!E2:E${maxRow},"Critical",'Security Test Cases'!H2:H${maxRow},"YES")` },
      { metric: "Confirmed High Findings", formula: `COUNTIFS('Security Test Cases'!E2:E${maxRow},"High",'Security Test Cases'!H2:H${maxRow},"YES")` },
    ]
  );

  const casesSheet = wb.addWorksheet("Security Test Cases");
  populateVulnerabilitySheet(casesSheet, cases);

  const confirmedSheet = wb.addWorksheet("Confirmed Vulnerabilities");
  const confirmed = cases.filter((c) => c.status === "FAIL" || c.confirmedVulnerability);
  populateVulnerabilitySheet(confirmedSheet, confirmed);

  const endpointSheet = wb.addWorksheet("Endpoint Inventory");
  endpointSheet.addRow(["Route Path", "HTTP Methods", "Auth Guard", "Admin Guard", "Source File"]);
  for (const ep of meta.vulMeta?.endpoints || []) {
    endpointSheet.addRow([ep.route, ep.methods.join(", "), ep.hasAuthGuard ? "YES" : "PUBLIC", ep.hasAdminGuard ? "YES" : "NO", ep.file]);
  }
  finalizeSheet(endpointSheet, [36, 22, 16, 16, 54]);

  const depSheet = wb.addWorksheet("Dependency Vulnerabilities");
  depSheet.addRow(["Workspace", "Package / Finding", "Severity", "Status", "Advisory / Details"]);
  for (const dep of meta.vulMeta?.dependencyFindings || []) {
    depSheet.addRow([dep.workspace, dep.packageName, dep.severity, dep.status, dep.details]);
  }
  if ((meta.vulMeta?.dependencyFindings || []).length === 0) {
    depSheet.addRow(["all", "npm audit / lockfile check", "Informational", "NOT TESTED", "No dependency audit entries recorded"]);
  }
  finalizeSheet(depSheet, [16, 28, 16, 16, 62], 4, 3);

  const riskSheet = wb.addWorksheet("Risk Summary");
  riskSheet.addRow(["Severity", "Total Cases", "Passed", "Confirmed Vulns (FAIL)", "Needs Review", "Not Tested"]);
  for (const sev of ["Critical", "High", "Medium", "Low", "Informational"]) {
    riskSheet.addRow([
      sev,
      { formula: `COUNTIF('Security Test Cases'!E2:E${maxRow},"${sev}")` },
      { formula: `COUNTIFS('Security Test Cases'!E2:E${maxRow},"${sev}",'Security Test Cases'!G2:G${maxRow},"PASS")` },
      { formula: `COUNTIFS('Security Test Cases'!E2:E${maxRow},"${sev}",'Security Test Cases'!H2:H${maxRow},"YES")` },
      { formula: `COUNTIFS('Security Test Cases'!E2:E${maxRow},"${sev}",'Security Test Cases'!G2:G${maxRow},"NEEDS REVIEW")` },
      { formula: `COUNTIFS('Security Test Cases'!E2:E${maxRow},"${sev}",'Security Test Cases'!G2:G${maxRow},"NOT TESTED")` },
    ]);
  }
  finalizeSheet(riskSheet, [18, 16, 14, 24, 16, 14], null, 1);

  await wb.xlsx.writeFile(outPath);
}

async function generateAppiumWorkbook(outPath, cases, meta) {
  const wb = new ExcelJS.Workbook();
  const maxRow = Math.max(2, cases.length + 1);

  const summary = wb.addWorksheet("Test Summary");
  addSummaryTable(
    summary,
    "MENTORA — Appium Mobile Frontend Test Report",
    `Generated: ${meta.timestamp} | Native Android (com.mentora.app) & Mobile Web`,
    [
      { metric: "Discovered & Registered Cases", formula: `COUNTA('Appium Test Cases'!A2:A${maxRow})`, note: "Target >= 300" },
      { metric: "Executed Cases", formula: "B7+B8+B10" },
      { metric: "Passed", formula: `COUNTIF('Appium Test Cases'!E2:E${maxRow},"PASS")` },
      { metric: "Failed", formula: `COUNTIF('Appium Test Cases'!E2:E${maxRow},"FAIL")` },
      { metric: "Not Tested (No Device/Appium)", formula: `COUNTIF('Appium Test Cases'!E2:E${maxRow},"NOT TESTED")` },
      { metric: "Needs Review", formula: `COUNTIF('Appium Test Cases'!E2:E${maxRow},"NEEDS REVIEW")` },
      { metric: "Pass Percentage (Executed)", formula: "IF(B6>0,B7/B6,0)", numFmt: "0.00%", note: "Never marks unexecuted tests as PASS" },
    ]
  );

  const casesSheet = wb.addWorksheet("Appium Test Cases");
  populateAppiumSheet(casesSheet, cases);

  const failedSheet = wb.addWorksheet("Failed Tests");
  failedSheet.addRow(["Test ID", "Module", "Test Name", "Screen", "Error Details", "Screenshot"]);
  const failed = cases.filter((c) => c.status === "FAIL");
  if (failed.length === 0) {
    failedSheet.addRow(["NONE", "Appium", "No failed Appium executions (see Device Information & Test Summary)", "-", "-", "-"]);
  } else {
    for (const f of failed) {
      failedSheet.addRow([f.id, f.subCategory, f.title, f.target, f.error || f.actualResult, f.screenshotPath || ""]);
    }
  }
  finalizeSheet(failedSheet, [14, 20, 38, 28, 48, 34]);

  const devSheet = wb.addWorksheet("Device Information");
  devSheet.addRow(["Property", "Detected Value"]);
  const dev = meta.appiumInfo || {};
  const devRows = [
    ["Appium Server URL", dev.serverUrl || "http://127.0.0.1:4723"],
    ["Appium Server Reachable", dev.serverReachable ? "YES" : "NO"],
    ["ADB Binary Detected", dev.adbPath || "NOT FOUND"],
    ["Attached Devices / Emulators", (dev.attachedDevices || []).length ? dev.attachedDevices.join(", ") : "None attached"],
    ["Available Android AVDs", (dev.availableAvds || []).length ? dev.availableAvds.join(", ") : "None listed"],
    ["Android APK Artifact Built", dev.apkPath || "Not checked"],
    ["iOS Simulator Available", process.platform === "darwin" ? "Check xcrun" : "Not available on Windows host"],
  ];
  for (const r of devRows) devSheet.addRow(r);
  finalizeSheet(devSheet, [32, 68]);

  const execSheet = wb.addWorksheet("Execution Details");
  execSheet.addRow(["Property", "Value"]);
  execSheet.addRow(["Execution Timestamp", meta.timestamp]);
  execSheet.addRow(["Honesty Rule Compliance", "Zero fabricated passes: cases marked NOT TESTED unless Appium + device/emulator actively responded."]);
  execSheet.addRow(["Host OS / Arch", `${meta.os} (${process.arch})`]);
  finalizeSheet(execSheet, [32, 72]);

  await wb.xlsx.writeFile(outPath);
}

async function generateLoadWorkbook(outPath, cases, meta) {
  const wb = new ExcelJS.Workbook();
  const maxRow = Math.max(2, cases.length + 1);

  const summary = wb.addWorksheet("Performance Summary");
  addSummaryTable(
    summary,
    "MENTORA — Load & Performance Test Report (k6 / HTTP Engine)",
    `Generated: ${meta.timestamp} | Target: ${meta.baseUrl}`,
    [
      { metric: "Discovered Load Scenarios", formula: `COUNTA('Load Test Cases'!A2:A${maxRow})`, note: "Target >= 300" },
      { metric: "Executed Scenarios", formula: "B7+B8+B10" },
      { metric: "Passed SLA Thresholds", formula: `COUNTIF('Load Test Cases'!G2:G${maxRow},"PASS")` },
      { metric: "Threshold Violations (Failed)", formula: `COUNTIF('Load Test Cases'!G2:G${maxRow},"FAIL")` },
      { metric: "Not Tested", formula: `COUNTIF('Load Test Cases'!G2:G${maxRow},"NOT TESTED")` },
      { metric: "Needs Review", formula: `COUNTIF('Load Test Cases'!G2:G${maxRow},"NEEDS REVIEW")` },
      { metric: "Pass Percentage (Executed)", formula: "IF(B6>0,B7/B6,0)", numFmt: "0.00%" },
      { metric: "Mean Avg Latency (ms)", formula: `IFERROR(AVERAGEIF('Load Test Cases'!G2:G${maxRow},"PASS",'Load Test Cases'!H2:H${maxRow}),AVERAGE('Load Test Cases'!H2:H${maxRow}))`, numFmt: "0.00" },
      { metric: "Peak P95 Latency (ms)", formula: `IFERROR(MAX('Load Test Cases'!K2:K${maxRow}),0)`, numFmt: "0.00" },
      { metric: "Mean Throughput (RPS)", formula: `IFERROR(AVERAGE('Load Test Cases'!M2:M${maxRow}),0)`, numFmt: "0.00" },
      { metric: "Total Requests Issued", formula: `SUM('Load Test Cases'!N2:N${maxRow})` },
      { metric: "Total Failed Requests", formula: `SUM('Load Test Cases'!O2:O${maxRow})` },
    ]
  );

  const casesSheet = wb.addWorksheet("Load Test Cases");
  populateLoadSheet(casesSheet, cases);

  const rtSheet = wb.addWorksheet("Response Time");
  rtSheet.addRow(["Test ID", "Scenario", "Endpoint", "VUs", "Avg (ms)", "Median (ms)", "P90 (ms)", "P95 (ms)", "P99 (ms)", "SLA P95 (ms)", "Status"]);
  for (const r of cases) {
    const m = r.metrics || {};
    rtSheet.addRow([
      r.id, r.title, r.target, Number(m.concurrency ?? 1),
      Number(m.avgMs ?? 0), Number(m.medianMs ?? 0), Number(m.p90Ms ?? 0),
      Number(m.p95Ms ?? 0), Number(m.p99Ms ?? 0), Number(r.thresholds?.p95Ms ?? 1500), r.status,
    ]);
  }
  finalizeSheet(rtSheet, [14, 38, 28, 8, 11, 12, 11, 11, 11, 14, 15], 11);

  const tpSheet = wb.addWorksheet("Throughput");
  tpSheet.addRow(["Test ID", "Scenario", "VUs", "Duration (ms)", "Total Requests", "RPS", "Bytes/sec", "KB/sec"]);
  for (const r of cases) {
    const m = r.metrics || {};
    const bps = Number(m.throughputBytesPerSec ?? 0);
    tpSheet.addRow([
      r.id, r.title, Number(m.concurrency ?? 1), Number(r.durationMs ?? 0),
      Number(m.totalRequests ?? 0), Number(m.rps ?? 0), bps, Number((bps / 1024).toFixed(2)),
    ]);
  }
  finalizeSheet(tpSheet, [14, 40, 8, 14, 15, 12, 14, 14]);

  const errSheet = wb.addWorksheet("Error Analysis");
  errSheet.addRow(["Test ID", "Scenario", "Endpoint", "Total Req", "Failed Req", "Error %", "Max Allowed Err %", "Evidence / Details"]);
  for (const r of cases) {
    const m = r.metrics || {};
    errSheet.addRow([
      r.id, r.title, r.target, Number(m.totalRequests ?? 0),
      Number(m.failedRequests ?? 0), Number(m.errorPct ?? 0),
      Number(r.thresholds?.maxErrorPct ?? 2), r.actualResult || "",
    ]);
  }
  finalizeSheet(errSheet, [14, 38, 28, 12, 12, 11, 18, 46]);

  const scaleSheet = wb.addWorksheet("Scalability Results");
  scaleSheet.addRow(["Concurrency Tier (VUs)", "Scenarios Count", "Passed", "Mean Avg Latency (ms)", "Mean P95 Latency (ms)", "Mean RPS", "Max Error %"]);
  for (const tier of [1, 10, 50, 100, 250, 500]) {
    scaleSheet.addRow([
      tier,
      { formula: `COUNTIF('Load Test Cases'!E2:E${maxRow},${tier})` },
      { formula: `COUNTIFS('Load Test Cases'!E2:E${maxRow},${tier},'Load Test Cases'!G2:G${maxRow},"PASS")` },
      { formula: `IFERROR(AVERAGEIF('Load Test Cases'!E2:E${maxRow},${tier},'Load Test Cases'!H2:H${maxRow}),0)` },
      { formula: `IFERROR(AVERAGEIF('Load Test Cases'!E2:E${maxRow},${tier},'Load Test Cases'!K2:K${maxRow}),0)` },
      { formula: `IFERROR(AVERAGEIF('Load Test Cases'!E2:E${maxRow},${tier},'Load Test Cases'!M2:M${maxRow}),0)` },
      { formula: `IFERROR(AVERAGEIF('Load Test Cases'!E2:E${maxRow},${tier},'Load Test Cases'!P2:P${maxRow}),0)` },
    ]);
  }
  finalizeSheet(scaleSheet, [24, 18, 14, 22, 22, 16, 16]);

  await wb.xlsx.writeFile(outPath);
}

async function generateConsolidatedWorkbook(outPath, grouped, meta) {
  const wb = new ExcelJS.Workbook();
  const selMax = Math.max(2, grouped.selenium.length + 1);
  const vulMax = Math.max(2, grouped.vulnerability.length + 1);
  const appMax = Math.max(2, grouped.appium.length + 1);
  const loadMax = Math.max(2, grouped.load.length + 1);

  const dash = wb.addWorksheet("Overall Dashboard");
  addSummaryTable(
    dash,
    "MENTORA — Consolidated Automated QA, Security, Mobile & Load Dashboard",
    `Generated: ${meta.timestamp} | Base URL: ${meta.baseUrl} | 100% Formula-Computed Cross-Sheet Totals`,
    [
      {
        metric: "Total Test Cases (Registered Across All 4 Suites)",
        formula: `COUNTA('Selenium Results'!A2:A${selMax})+COUNTA('Vulnerability Results'!A2:A${vulMax})+COUNTA('Appium Results'!A2:A${appMax})+COUNTA('Load Testing Results'!A2:A${loadMax})`,
        note: "Target >= 1,200",
      },
      {
        metric: "Discovered Test Cases",
        value: meta.discoveredTotal || grouped.all.length,
        note: `Duplicate IDs detected: ${meta.duplicateIdCount ?? 0}`,
      },
      { metric: "Executed Test Cases", formula: "B8+B9+B11", note: "Passed + Failed + Needs Review" },
      {
        metric: "Passed",
        formula: `COUNTIF('Selenium Results'!E2:E${selMax},"PASS")+COUNTIF('Vulnerability Results'!G2:G${vulMax},"PASS")+COUNTIF('Appium Results'!E2:E${appMax},"PASS")+COUNTIF('Load Testing Results'!G2:G${loadMax},"PASS")`,
      },
      {
        metric: "Failed",
        formula: `COUNTIF('Selenium Results'!E2:E${selMax},"FAIL")+COUNTIF('Vulnerability Results'!G2:G${vulMax},"FAIL")+COUNTIF('Appium Results'!E2:E${appMax},"FAIL")+COUNTIF('Load Testing Results'!G2:G${loadMax},"FAIL")`,
      },
      {
        metric: "Not Tested",
        formula: `COUNTIF('Selenium Results'!E2:E${selMax},"NOT TESTED")+COUNTIF('Vulnerability Results'!G2:G${vulMax},"NOT TESTED")+COUNTIF('Appium Results'!E2:E${appMax},"NOT TESTED")+COUNTIF('Load Testing Results'!G2:G${loadMax},"NOT TESTED")`,
      },
      {
        metric: "Needs Review",
        formula: `COUNTIF('Selenium Results'!E2:E${selMax},"NEEDS REVIEW")+COUNTIF('Vulnerability Results'!G2:G${vulMax},"NEEDS REVIEW")+COUNTIF('Appium Results'!E2:E${appMax},"NEEDS REVIEW")+COUNTIF('Load Testing Results'!G2:G${loadMax},"NEEDS REVIEW")`,
      },
      {
        metric: "Overall Pass Percentage (Executed Cases)",
        formula: "IF(B7>0,B8/B7,0)",
        numFmt: "0.00%",
        note: "Strict ratio excluding NOT TESTED cases",
      },
      {
        metric: "Confirmed Security Vulnerabilities",
        formula: `COUNTIF('Vulnerability Results'!H2:H${vulMax},"YES")`,
        note: "Verified from Security suite",
      },
      {
        metric: "Critical Findings",
        formula: `COUNTIFS('Vulnerability Results'!E2:E${vulMax},"Critical",'Vulnerability Results'!H2:H${vulMax},"YES")`,
      },
      {
        metric: "High Findings",
        formula: `COUNTIFS('Vulnerability Results'!E2:E${vulMax},"High",'Vulnerability Results'!H2:H${vulMax},"YES")`,
      },
      {
        metric: "Performance Summary — Mean P95 Latency (ms)",
        formula: `IFERROR(AVERAGE('Load Testing Results'!K2:K${loadMax}),0)`,
        numFmt: "0.00",
      },
      {
        metric: "Performance Summary — Mean Throughput (RPS)",
        formula: `IFERROR(AVERAGE('Load Testing Results'!M2:M${loadMax}),0)`,
        numFmt: "0.00",
      },
    ]
  );

  // Add Category Breakdown table right below row 19 on Overall Dashboard
  const catHdr = dash.getRow(20);
  catHdr.values = ["Category", "Discovered", "Passed / Failed / Not Tested", "Pass Rate (Executed)"];
  catHdr.height = 24;
  catHdr.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navyHeader } };
    applyBorder(cell);
  });
  const cats = [
    ["Selenium Web E2E", `COUNTA('Selenium Results'!A2:A${selMax})`, `'Selenium Results'!E2:E${selMax}`],
    ["Backend Vulnerability", `COUNTA('Vulnerability Results'!A2:A${vulMax})`, `'Vulnerability Results'!G2:G${vulMax}`],
    ["Appium Mobile E2E", `COUNTA('Appium Results'!A2:A${appMax})`, `'Appium Results'!E2:E${appMax}`],
    ["Load & Performance", `COUNTA('Load Testing Results'!A2:A${loadMax})`, `'Load Testing Results'!G2:G${loadMax}`],
  ];
  cats.forEach(([label, countFormula, statusRange], idx) => {
    const r = dash.getRow(21 + idx);
    r.getCell(1).value = label;
    r.getCell(2).value = { formula: countFormula };
    r.getCell(3).value = {
      formula: `COUNTIF(${statusRange},"PASS")&" Pass / "&COUNTIF(${statusRange},"FAIL")&" Fail / "&COUNTIF(${statusRange},"NOT TESTED")&" Not Tested"`,
    };
    r.getCell(4).value = {
      formula: `IF((COUNTIF(${statusRange},"PASS")+COUNTIF(${statusRange},"FAIL")+COUNTIF(${statusRange},"NEEDS REVIEW"))>0, COUNTIF(${statusRange},"PASS")/(COUNTIF(${statusRange},"PASS")+COUNTIF(${statusRange},"FAIL")+COUNTIF(${statusRange},"NEEDS REVIEW")), 0)`,
    };
    r.getCell(4).numFmt = "0.00%";
    for (let c = 1; c <= 4; c++) applyBorder(r.getCell(c));
  });
  dash.getColumn(4).width = 24;

  const selSheet = wb.addWorksheet("Selenium Results");
  populateSeleniumSheet(selSheet, grouped.selenium);

  const vulSheet = wb.addWorksheet("Vulnerability Results");
  populateVulnerabilitySheet(vulSheet, grouped.vulnerability);

  const appSheet = wb.addWorksheet("Appium Results");
  populateAppiumSheet(appSheet, grouped.appium);

  const loadSheet = wb.addWorksheet("Load Testing Results");
  populateLoadSheet(loadSheet, grouped.load);

  const failedSheet = wb.addWorksheet("Failed Test Cases");
  failedSheet.addRow(["Test ID", "Category", "Sub-Category", "Title", "Target", "Severity", "Evidence / Error"]);
  const allFailed = grouped.all.filter((c) => c.status === "FAIL");
  if (allFailed.length === 0) {
    failedSheet.addRow(["NONE", "All", "-", "Zero failed test cases across executed suites", "-", "-", "-"]);
  } else {
    for (const f of allFailed) {
      failedSheet.addRow([f.id, f.category, f.subCategory, f.title, f.target, f.severity || "-", f.error || f.actualResult]);
    }
  }
  finalizeSheet(failedSheet, [14, 16, 22, 40, 30, 14, 52], null, 6);

  const notTestedSheet = wb.addWorksheet("Not Tested Cases");
  notTestedSheet.addRow(["Test ID", "Category", "Sub-Category", "Title", "Target", "Reason / Prerequisite"]);
  for (const nt of grouped.all.filter((c) => c.status === "NOT TESTED")) {
    notTestedSheet.addRow([nt.id, nt.category, nt.subCategory, nt.title, nt.target, nt.actualResult]);
  }
  finalizeSheet(notTestedSheet, [14, 16, 22, 40, 30, 56]);

  const riskSheet = wb.addWorksheet("Risk Summary");
  riskSheet.addRow(["Severity", "Total Cases", "Passed", "Confirmed Vulns (FAIL)", "Needs Review", "Not Tested"]);
  for (const sev of ["Critical", "High", "Medium", "Low", "Informational"]) {
    riskSheet.addRow([
      sev,
      { formula: `COUNTIF('Vulnerability Results'!E2:E${vulMax},"${sev}")` },
      { formula: `COUNTIFS('Vulnerability Results'!E2:E${vulMax},"${sev}",'Vulnerability Results'!G2:G${vulMax},"PASS")` },
      { formula: `COUNTIFS('Vulnerability Results'!E2:E${vulMax},"${sev}",'Vulnerability Results'!H2:H${vulMax},"YES")` },
      { formula: `COUNTIFS('Vulnerability Results'!E2:E${vulMax},"${sev}",'Vulnerability Results'!G2:G${vulMax},"NEEDS REVIEW")` },
      { formula: `COUNTIFS('Vulnerability Results'!E2:E${vulMax},"${sev}",'Vulnerability Results'!G2:G${vulMax},"NOT TESTED")` },
    ]);
  }
  finalizeSheet(riskSheet, [18, 16, 14, 24, 16, 14], null, 1);

  await wb.xlsx.writeFile(outPath);
}

async function safeWriteWorkbook(wb, outPath) {
  try {
    await wb.xlsx.writeFile(outPath);
  } catch (err) {
    if (err && (err.code === "EBUSY" || err.errno === -4082)) {
      const fallback = outPath.replace(/\.xlsx$/, ".latest.xlsx");
      await wb.xlsx.writeFile(fallback);
      console.warn(
        `WARNING: '${path.basename(outPath)}' is locked by an open viewer (Excel). Wrote updated copy to '${path.basename(fallback)}'. Close Excel and run 'npm run report' to overwrite '${path.basename(outPath)}'.`
      );
      return;
    }
    throw err;
  }
}

async function generateAllExcelWorkbooks(reportsDir, grouped, meta) {
  const wbPaths = [
    [generateSeleniumWorkbook, path.join(reportsDir, "selenium-results.xlsx"), grouped.selenium],
    [generateVulnerabilityWorkbook, path.join(reportsDir, "vulnerability-results.xlsx"), grouped.vulnerability],
    [generateAppiumWorkbook, path.join(reportsDir, "appium-results.xlsx"), grouped.appium],
    [generateLoadWorkbook, path.join(reportsDir, "load-test-results.xlsx"), grouped.load],
    [generateConsolidatedWorkbook, path.join(reportsDir, "consolidated-results.xlsx"), grouped],
  ];
  for (const [fn, targetPath, dataArg] of wbPaths) {
    try {
      await fn(targetPath, dataArg, meta);
    } catch (err) {
      if (err && (err.code === "EBUSY" || err.errno === -4082)) {
        const fallback = targetPath.replace(/\.xlsx$/, ".latest.xlsx");
        await fn(fallback, dataArg, meta);
        console.warn(
          `WARNING: '${path.basename(targetPath)}' is open in Excel (EBUSY). Saved updated workbook to '${path.basename(fallback)}'.`
        );
      } else {
        throw err;
      }
    }
  }
}

module.exports = {
  generateAllExcelWorkbooks,
};
