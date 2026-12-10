# MENTORA Automated Testing Framework (1,200+ Test Cases)

Unified quality assurance, security auditing, mobile E2E, load benchmarking, and automated reporting suite for **MENTORA** (`web/`, `mobile/`, `android/`), maintained cleanly inside `c:\Mentora\tests\`.

## Folder Structure

```text
tests/
├── selenium-tests/       # 320 Web E2E test cases (Selenium WebDriver + Headless Chrome)
│   ├── config/
│   ├── pages/            # BasePage, HomePage, AuthPage, PortalAndExplorePage
│   ├── test-data/
│   ├── utils/
│   └── tests/login-tests.js
├── vulnerability-tests/  # 320 Backend & DB Security checks across 8 security domains
│   ├── authentication-tests/
│   ├── authorization-tests/
│   ├── injection-tests/
│   ├── api-security-tests/
│   ├── file-upload-tests/
│   ├── session-tests/
│   ├── input-validation-tests/
│   ├── dependency-tests/
│   └── tests/backend-inspector.js
├── appium-tests/         # 325 Mobile E2E cases (WebdriverIO + UiAutomator2 / XCUITest)
│   ├── config/wdio.conf.js
│   ├── pages/
│   ├── test-data/
│   ├── utils/appium-runner.js
│   └── tests/mobile-e2e-tests.js
├── load-tests/           # 324 Load & Performance scenarios (1, 10, 50, 100, 250, 500 VUs)
│   ├── config/
│   ├── scenarios/*.k6.js # Native k6 ES module scripts
│   ├── test-data/
│   ├── utils/load-runner.js
│   └── tests/load-tests.js
├── test-reports/         # 5 ExcelJS workbooks + Markdown Security Report + failure screenshots
│   ├── selenium-results.xlsx
│   ├── vulnerability-results.xlsx
│   ├── appium-results.xlsx
│   ├── load-test-results.xlsx
│   ├── consolidated-results.xlsx
│   └── security-test-case-results.md
└── test-utils/           # Discovery, Executor, ExcelJS & Markdown Report Engine, Summary
```

## Quick Execution Commands

First ensure the Next.js production build is current:
```powershell
cd c:\Mentora\web
npm run build
```

Then run discovery or execution inside `c:\Mentora\tests`:
```powershell
cd c:\Mentora\tests

# 1. Discover and verify all 1,280+ test IDs & minimums (>=300 per suite, 0 duplicates)
npm run discover

# 2. Run ALL four categories sequentially (auto-manages local Next.js test server on port 3199)
npm test

# 3. Run individual categories
npm run test:selenium
npm run test:vulnerability
npm run test:appium
npm run test:load

# 4. Regenerate Excel workbooks & Markdown report from cached latest run
npm run report
npm run summary
```

## Environment & Honest Execution Rules

- **Selenium:** Runs live against headless Google Chrome. Captures screenshots to `tests/test-reports/screenshots/<ID>.png` on failures.
- **Vulnerability:** Auto-discovers Next.js API handlers, inspects `firestore.rules`, `storage.rules`, middleware, secret exposure, `npm audit`, and live HTTP responses. Tests requiring live `mentora-883e8` credentials are recorded honestly as `NOT TESTED` when unconfigured.
- **Appium:** Checks `http://127.0.0.1:4723/status` and `adb devices`. If no compatible Android Emulator/device or Appium server is active, cases are reported strictly as `NOT TESTED` (zero fabricated passes).
- **Load Testing:** Runs native `k6` scripts when `k6` CLI is installed, or falls back to Node's HTTP concurrency pool measuring genuine latency (`avg`, `median`, `P90`, `P95`, `P99`), RPS, bytes/sec, and error rates against SLA thresholds.
