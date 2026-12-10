# MENTORA — Backend Vulnerability & Security Audit Report

**Generated:** 2026-12-10T18:12:19.551Z  
**Target Application:** `c:\Mentora\web` (`http://127.0.0.1:3199`)  
**Backend Technology Stack:** Next.js 15.5 App Router (TypeScript) + Firebase Auth / Cloud Firestore / Firebase Storage + Next.js Edge Middleware + Razorpay/Stripe HMAC Webhooks  
**Discovered Endpoints:** 32 API route handler(s)

---

## 1. Final Security Test Statistics

| Metric | Count |
| :--- | ---: |
| Total Security Test Cases | 320 |
| Executed Security Cases | 288 |
| Passed Controls (`PASS`) | 283 |
| Failed Controls (`FAIL`) | 2 |
| Potential Risks / Review Needed (`NEEDS REVIEW`) | 3 |
| Not Tested (Live Infra Required - `NOT TESTED`) | 32 |
| Confirmed Vulnerabilities | 2 |
| Pass Rate (Executed Cases) | 98.26% |

## 2. Severity-Wise Breakdown

| Severity | Total | Passed | Confirmed FAIL | Needs Review | Not Tested |
| :--- | ---: | ---: | ---: | ---: | ---: |
| Critical | 77 | 71 | 0 | 0 | 6 |
| High | 101 | 89 | 1 | 1 | 10 |
| Medium | 100 | 81 | 1 | 2 | 16 |
| Low | 42 | 42 | 0 | 0 | 0 |
| Informational | 0 | 0 | 0 | 0 | 0 |

## 3. Confirmed Vulnerabilities

| ID | Severity | Title | Target | Evidence | Remediation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| VULN-281 | High | Production Web dependencies contain zero Critical/High npm audit vulnerabilities | `web/package.json + web/package-lock.json` | 1 Critical/High Web dependency finding(s): postcss(High) | Run 'npm audit fix' in c:\Mentora\web and upgrade flagged production packages. |
| VULN-283 | Medium | Automated testing suite dependencies verified cleanly without Critical/High flaws | `tests/package.json` | Critical/High findings in tests/: @puppeteer/browsers, @wdio/config, @wdio/utils, basic-ftp, exceljs, extract-zip, get-uri, pac-proxy-agent, proxy-agent, unzipper, webdriver, webdriverio | Keep tests/ dev/runner packages patched. |

## 4. Potential Risks & Items Requiring Review

- **VULN-153** (Medium) — *API Rate Limiting: Login / Registration / Contact burst behavior (NEEDS REVIEW without edge WAF)* (`/api/contact`): No in-app token bucket / Redis rate limiter middleware found in web/src; relies on hosting WAF / Firebase Auth abuse protection.
- **VULN-282** (High) — *Mobile Expo Go dependencies contain zero Critical/High npm audit vulnerabilities* (`mobile/package.json + mobile/package-lock.json`): 7 Moderate/Low advisories: @expo/fingerprint, css-select, css-what, expo, lucide-react-native, minimatch, react-native-svg
- **VULN-194** (Medium) — *Content-Disposition / signed URL expiry bounded on /api/admin/documents* (`web/src/app/api/**`): Verify signed URL expiry duration in admin/documents/route.ts.

## 5. Security Tests Not Performed (Live Infrastructure Prerequisite)

- **VULN-029** (High) — *Live rejected registration for duplicate existing Firebase email address*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-030** (High) — *Live Firebase ID token exchange mints HttpOnly mentora_session cookie*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-031** (High) — *Live expired Firebase ID token (>1h) rejected with HTTP 401 by verifyIdToken*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-032** (Critical) — *Live revoked Firebase refresh token fails verifySessionCookie(true) with redirect*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-033** (Critical) — *Live student account blocked on /admin/login with HTTP/UI error and zero cookie*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-034** (Medium) — *Live TOTP MFA challenge enforced on enrolled accounts during sign-in*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-035** (Medium) — *Live password reset oobCode invalidation after single use*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-036** (Critical) — *Live admin role attempt via POST /api/auth/register returns exact HTTP 403 with Firebase live*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-037** (Medium) — *Live unverified student account restrictions checked per policy*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-038** (High) — *Live Google OAuth callback validates authentic Firebase ID token claims*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-039** (High) — *Live suspended user session immediately terminated via verifySessionCookie + guard*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-040** (Medium) — *Live audit log entry written on sensitive authentication denial/admin escalation attempt*: Firebase Admin SDK not configured in web/.env.local; live Firebase Auth token verification deferred cleanly (never fabricated).
- **VULN-078** (Critical) — *Live Firebase Rules Emulator: Student A cannot read Student B profile or bookings*: Live Firebase credentials / Rules Emulator not connected in local environment.
- **VULN-079** (Critical) — *Live Firebase Rules Emulator: Teacher A cannot update Teacher B verification_status*: Live Firebase credentials / Rules Emulator not connected in local environment.
- **VULN-080** (Critical) — *Live API: Teacher role caller receives 403 Forbidden from POST /api/admin/verify-teacher*: Live Firebase credentials / Rules Emulator not connected in local environment.
- **VULN-181** (High) — *Oversized >15MB file rejected in live Storage teacher-documents*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-182** (High) — *SVG/HTML XSS file rejected on live Storage avatars bucket*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-183** (High) — *Cross-user read blocked on live Storage teacher-documents/{otherTeacher}*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-184** (High) — *Unauthenticated download blocked on live Storage assignment-submissions*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-185** (High) — *Non-participant write blocked on live Storage chat-attachments/{otherConv}*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-186** (Medium) — *Double extension shell filename test.php.png handled as binary object (never executed)*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-187** (Medium) — *Path traversal filename ../../evil.pdf normalized safely in Storage path builder*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-189** (Medium) — *Chat attachment upload verifies participant membership on live Firestore/Storage*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-190** (Medium) — *Learning materials upload rejected when student attempts write under teacher prefix*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-191** (Medium) — *Assignment submission read blocked when unrelated student requests download URL*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-192** (Medium) — *Avatar upload >5MB rejected by Firebase Storage rules at edge*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-193** (Medium) — *Empty zero-byte upload skipped in register route uploadToFirebaseStorage()*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-195** (Medium) — *Malicious null-byte filename %00 sanitized safely*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-197** (Medium) — *Corrupted image buffer upload does not crash registration route*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-198** (Medium) — *Excessive concurrent multipart upload payload throttled gracefully*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-199** (Medium) — *Temporary verification object cleanup handled on signup failure rollback*: Live Firebase Storage bucket / Emulator not configured in local environment.
- **VULN-200** (Medium) — *Firebase Storage bucket CORS avoids wildcard anonymous file overwrites*: Live Firebase Storage bucket / Emulator not configured in local environment.

## 6. Dependency Audit Findings (`npm audit`)

| Workspace | Package / Check | Severity | Status | Details |
| :--- | :--- | :--- | :--- | :--- |
| web | @google-cloud/firestore | Medium | NEEDS REVIEW | google-gax (fixAvailable=true) |
| web | @google-cloud/storage | Medium | NEEDS REVIEW | retry-request; teeny-request (fixAvailable=true) |
| web | firebase-admin | Medium | NEEDS REVIEW | @google-cloud/firestore; @google-cloud/storage (fixAvailable=true) |
| web | gaxios | Medium | NEEDS REVIEW | uuid (fixAvailable=true) |
| web | google-gax | Medium | NEEDS REVIEW | retry-request; uuid (fixAvailable=true) |
| web | next | Medium | NEEDS REVIEW | postcss (fixAvailable=true) |
| web | postcss | High | FAIL | PostCSS has XSS via Unescaped </style> in its CSS Stringify Output; PostCSS: Arbitrary file read and information disclosure via attacker-controlled sourceMappingURL in CSS comments; PostCSS: incomplete fix of GHSA-6g55-p6wh-862q — attacker-controlled sourceMappingURL reads arbitrary .map files when `from` is unset; PostCSS: Path Traversal in Previous Source Map Auto-Loading (sourceMappingURL) leads to Arbitrary .map File Disclosure (fixAvailable=true) |
| web | retry-request | Medium | NEEDS REVIEW | teeny-request (fixAvailable=true) |
| web | teeny-request | Medium | NEEDS REVIEW | uuid (fixAvailable=true) |
| web | uuid | Medium | NEEDS REVIEW | uuid: Missing buffer bounds check in v3/v5/v6 when buf is provided (fixAvailable=true) |
| mobile | @expo/fingerprint | Medium | NEEDS REVIEW | minimatch (fixAvailable=true) |
| mobile | css-select | Medium | NEEDS REVIEW | css-what (fixAvailable=false) |
| mobile | css-what | Medium | NEEDS REVIEW | css-what accepts and re-emits raw CSS structural delimiters in selectors (scope-escape / CSS injection in consumers); css-what: Deeply nested selectors overflow the parser call stack; css-what: Serializing deeply nested selector ASTs exhausts the call stack (fixAvailable=false) |
| mobile | expo | Medium | NEEDS REVIEW | @expo/fingerprint (fixAvailable=true) |
| mobile | lucide-react-native | Medium | NEEDS REVIEW | react-native-svg (fixAvailable=false) |
| mobile | minimatch | Medium | NEEDS REVIEW | minimatch has potential denial of service via globparts amplification; minimatch: minimatch.escape() output matches more or less than the literal input (fixAvailable=true) |
| mobile | react-native-svg | Medium | NEEDS REVIEW | css-select (fixAvailable=false) |
| tests | @puppeteer/browsers | High | FAIL | extract-zip; proxy-agent (fixAvailable=true) |
| tests | @wdio/config | High | FAIL | @wdio/utils; glob (fixAvailable=true) |
| tests | @wdio/utils | High | FAIL | @puppeteer/browsers (fixAvailable=true) |
| tests | archiver | Medium | NEEDS REVIEW | archiver-utils; readdir-glob; zip-stream (fixAvailable=true) |
| tests | archiver-utils | Medium | NEEDS REVIEW | glob (fixAvailable=true) |
| tests | basic-ftp | High | FAIL | basic-ftp: Quadratic-time CPU denial of service in Client.list() Unix directory-listing parser (RE_LINE backtracking); basic-ftp: Uncaught TypeError in MLSD directory-listing parser via __proto__ fact name causes DoS in Client.list(); basic-ftp: Uncaught exception crashes the Node.js process when a password (or resumed-download path) contains CR/LF (fixAvailable=true) |
| tests | cheerio | Medium | NEEDS REVIEW | cheerio-select (fixAvailable=true) |
| tests | cheerio-select | Medium | NEEDS REVIEW | css-select; css-what (fixAvailable=true) |
| tests | css-select | Medium | NEEDS REVIEW | css-what (fixAvailable=true) |
| tests | css-what | Medium | NEEDS REVIEW | css-what accepts and re-emits raw CSS structural delimiters in selectors (scope-escape / CSS injection in consumers); css-what: Deeply nested selectors overflow the parser call stack; css-what: Serializing deeply nested selector ASTs exhausts the call stack (fixAvailable=true) |
| tests | exceljs | High | FAIL | archiver; unzipper; uuid (fixAvailable=true) |
| tests | extract-zip | High | FAIL | extract-zip unvalidated symlink path traversal; extract-zip allows arbitrary file writes through symlink archive entries (fixAvailable=true) |
| tests | get-uri | High | FAIL | basic-ftp (fixAvailable=true) |
| tests | glob | Medium | NEEDS REVIEW | Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal; Glob: Absolute `ignore` pattern silently bypassed when `root`/`cwd` path contains braces; minimatch (fixAvailable=true) |
| tests | minimatch | Medium | NEEDS REVIEW | minimatch has potential denial of service via globparts amplification; minimatch: minimatch.escape() output matches more or less than the literal input (fixAvailable=true) |
| tests | pac-proxy-agent | High | FAIL | get-uri (fixAvailable=true) |
| tests | proxy-agent | High | FAIL | pac-proxy-agent (fixAvailable=true) |
| tests | readdir-glob | Medium | NEEDS REVIEW | minimatch (fixAvailable=true) |
| tests | rimraf | Medium | NEEDS REVIEW | glob (fixAvailable=true) |
| tests | unzipper | High | FAIL | unzipper: Zip Slip Arbitrary File Write via Sibling-Prefix Path Validation Bypass (fixAvailable=true) |
| tests | uuid | Medium | NEEDS REVIEW | uuid: Missing buffer bounds check in v3/v5/v6 when buf is provided (fixAvailable=true) |
| tests | webdriver | High | FAIL | @wdio/config; @wdio/utils (fixAvailable=true) |
| tests | webdriverio | High | FAIL | @wdio/config; @wdio/utils; archiver; cheerio; webdriver (fixAvailable=true) |

## 7. Supporting Endpoint Inventory

| Route | Methods | Auth Guard | Admin Guard |
| :--- | :--- | :--- | :--- |
| `/api/admin/bookings` | POST | YES | YES |
| `/api/admin/documents` | GET | YES | YES |
| `/api/admin/operations` | POST | YES | YES |
| `/api/admin/reports/export` | GET | YES | YES |
| `/api/admin/subjects` | POST, PATCH, DELETE | YES | YES |
| `/api/admin/users` | GET, PATCH | YES | YES |
| `/api/admin/verify-teacher` | POST | YES | YES |
| `/api/ai/chat` | GET, POST, PATCH, DELETE | YES | NO |
| `/api/ai/post-class` | GET, POST, PATCH | YES | NO |
| `/api/ai/recommend` | POST | YES | NO |
| `/api/ai/study-plan` | GET, POST, PATCH, DELETE | YES | NO |
| `/api/auth/register` | POST | PUBLIC | NO |
| `/api/auth/session` | POST, DELETE | PUBLIC | NO |
| `/api/bookings` | POST | YES | NO |
| `/api/bookings/[id]` | PATCH | YES | NO |
| `/api/classes/[id]/access` | GET | YES | NO |
| `/api/classes/[id]/complete` | POST | YES | NO |
| `/api/classes/[id]/start` | POST | YES | NO |
| `/api/contact` | POST | YES | NO |
| `/api/conversations` | POST | YES | NO |
| `/api/health` | GET | PUBLIC | NO |
| `/api/notifications/dispatch` | POST | YES | NO |
| `/api/notifications/push-token` | POST, DELETE | YES | NO |
| `/api/payments/[id]/receipt` | GET | YES | NO |
| `/api/payments/checkout` | POST | YES | NO |
| `/api/payments/razorpay/verify` | POST | YES | NO |
| `/api/payments/stripe/confirm` | POST | YES | NO |
| `/api/payments/webhook` | POST | YES | NO |
| `/api/reviews` | POST | YES | NO |
| `/api/subscriptions` | GET, POST, PATCH | YES | NO |
| `/api/teacher/resubmit` | POST | YES | NO |
| `/api/teachers/[id]/slots` | GET | PUBLIC | NO |

## 8. Remediation Recommendations

1. Maintain strict HTTP security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, and `Content-Security-Policy`) in `web/next.config.ts`.
2. Configure Firebase Admin & client credentials (`web/.env.local`, `mobile/.env`, `android/app/google-services.json`) and deploy `firestore.rules` + `storage.rules` to `mentora-883e8` so live RBAC/IDOR token tests run continuously in staging.
3. Run `npm audit`, Semgrep, Trivy, and Gitleaks in GitHub Actions (`.github/workflows/automated-testing.yml`) on every PR and push.
