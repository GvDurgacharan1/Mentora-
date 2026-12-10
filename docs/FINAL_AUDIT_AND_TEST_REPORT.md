# MENTORA — Complete Firebase Migration, Security, Database, Functional & Build Audit Report

**Project:** MENTORA — Smart Student-Teacher Booking Platform  
**Target Firebase Project:** `mentora-883e8` (`https://console.firebase.google.com/project/mentora-883e8/overview`)  
**Platforms Audited:** Web (`c:\Mentora\web`), Expo Go Mobile (`c:\Mentora\mobile`), Native Kotlin Android (`c:\Mentora\android`)  
**Audit Date:** 2026-12-10

---

## 1. Executive Summary

All three MENTORA client applications (`web/`, `mobile/`, `android/`) have been migrated off Supabase PostgreSQL onto **Google Firebase (`mentora-883e8`: Firebase Authentication, Cloud Firestore, Firebase Storage, and Firebase Cloud Messaging)** paired with transactional Next.js API Route Handlers backed by `firebase-admin`.

- **Legacy Supabase Removal:** `@supabase/*` dependencies were removed from `web/package.json` and `mobile/package.json`; `c:\Mentora\supabase\`, `web/src/lib/supabase/`, `mobile/src/lib/supabase.ts`, `SupabaseApi.kt`, and `SupabaseRealtimeManager.kt` were deleted. Zero source references remain in Web, Mobile, or Android application code (verified via repository-wide search and `firebase-audit.test.ts`).
- **25 Canonical Entities Implemented & Rule-Guarded:** All 25 audited entities (`profiles`, `student_profiles`, `teacher_profiles`, `teacher_qualifications`, `subjects`, `teacher_subjects`, `availability`, `bookings`, `payments`, `refunds`, `payouts`, `conversations`, `conversation_participants`, `messages`, `classes`, `attendance`, `learning_materials`, `assignments`, `assignment_submissions`, `reviews`, `favorites`, `notifications`, `complaints`, `subscriptions`, `audit_logs`) plus supporting lock/ledger/AI collections (`booking_locks`, `booking_events`, `transaction_logs`, `teacher_verification_history`, `subscription_plans`, `announcements`, `system_settings`, `push_tokens`, `ai_chat_messages`, `ai_study_plans`, `ai_learning_objectives`, `contact_messages`) are mapped in [collections.ts](file:///c:/Mentora/web/src/lib/firebase/collections.ts), indexed in [firestore.indexes.json](file:///c:/Mentora/firestore.indexes.json), and protected in [firestore.rules](file:///c:/Mentora/firestore.rules) and [storage.rules](file:///c:/Mentora/storage.rules).
- **Offline Build, Unit, Security & HTTP Probe Results:** TypeScript checks, Vitest audit suites (44 tests across 9 files using mocked `firebase-admin`/session/serializable in-memory transaction harness), ESLint (0 errors, 6 non-blocking warnings), Next.js production build (47/47 static pages + dynamic App Router & API routes + Edge Middleware), Next.js HTTP route/redirect probes (`18` public `200`, `3` protected `307`), Expo Go TypeScript + Hermes bundle export (`3756` modules, `7.9MB` `.hbc`), and Android Gradle `testDebugUnitTest` (`4/4` tests) + `assembleDebug` (`app-debug.apk`) all passed after final edits.
- **Additional Operational & Legal UX Parity:** Implemented all 15 additional platform screens/states across Web, Native Android, and Expo Go: `Onboarding`, `No teachers found` (with filter reset), `Booking successful`, `Booking cancelled`, `Payment failed` (retry/recovery), `Teacher pending verification` (3-step tracker), `Teacher rejected` (feedback & resubmission), `No upcoming classes`, `No messages`, `Internet disconnected` (live connectivity monitoring), `Account suspended`, `Privacy policy`, `Terms and conditions`, `Cancellation policy`, and `Help centre`.
- **Live Cloud Execution Status:** Live integration against `mentora-883e8` (Cloud Firestore writes, Google OAuth, email verification, Firebase Storage uploads, live Razorpay/Stripe checkout redirects, FCM/Expo push delivery, and interactive browser/emulator E2E UI flows) **could not be executed yet** because `web/.env.local`, `mobile/.env`, and `android/app/google-services.json` do not exist in the workspace (`Test-Path` returned `False` for all three).

---

## 2. Passed Tests & Build Verification

### 2.1 Web Application (`c:\Mentora\web`)

| Check | Command | Scope & Conditions | Outcome |
| :--- | :--- | :--- | :--- |
| TypeScript Check | `npx tsc --noEmit` | Full Web app, scripts, and `tests/*` | **Passed** (0 errors) |
| Unit, Security & Concurrency Suite | `npm test` (`vitest run --config vitest.config.mts`) | 9 test files (`slots`, `firebase-audit`, `comms`, `discovery`, `auth`, `admin`, `finance`, `ai`, `rbac`). Route/Firebase Admin checks execute against mocked `firebase-admin` / `getVerifiedServerSession` and a serializable in-memory transactional Firestore harness (not live `mentora-883e8`). | **44 / 44 Passed** |
| ESLint Check | `npm run lint` | Next.js ESLint config across `web/src` | **Passed** (0 errors, 6 non-blocking warnings: unused variables/ref warning in 5 UI files) |
| Production Build | `npm run build` (`next build --turbopack`) | All 47 static/dynamic App Router pages, API routes, and Edge Middleware (`39.7 kB`) | **Passed** |
| Local Production HTTP & RBAC Probe | `node node_modules\next\dist\bin\next start -p 3199` | Live HTTP checks against built production server (unconfigured Firebase env):<br>• 18 public & policy routes (`/`, `/onboarding`, `/teachers`, `/subjects`, `/how-it-works`, `/help-centre`, `/about`, `/contact`, `/privacy-policy`, `/terms`, `/cancellation-policy`, `/account-suspended`, `/login`, `/register`, `/register/student`, `/register/teacher`, `/admin/login`, `/api/health`) returned **HTTP 200**.<br>• Protected dashboards (`/student/dashboard`, `/teacher/dashboard`, `/admin/dashboard`) returned **HTTP 307** redirecting to `/login?next=...` and `/admin/login?next=...`. | **Passed** |

### 2.2 Expo Go Mobile App (`c:\Mentora\mobile`)

| Check | Command | Scope & Conditions | Outcome |
| :--- | :--- | :--- | :--- |
| TypeScript Check | `npx tsc --noEmit` | All Expo Router screens, `AuthContext.tsx`, `firebase.ts`, `LegalHelpModal`, `NetworkOfflineBanner`, components | **Passed** (0 errors) |
| Android Hermes Bundle Export | `npx expo export --platform android --output-dir .expo-export-check` | Compiled full Expo Router JS bundle (`3756` modules, `entry-be2c98c2b0921ee2e9c9665e247ed9e6.hbc` `7.9MB`, 28 assets; temporary output removed after check) | **Passed** |

### 2.3 Native Kotlin + Jetpack Compose Android App (`c:\Mentora\android`)

| Check | Command | Scope & Conditions | Outcome |
| :--- | :--- | :--- | :--- |
| Unit Tests | `gradle.bat testDebugUnitTest --no-daemon` | `com.mentora.app.BookingLogicTest` (roles, teacher verification/rejection fields, booking reference & cancellation fields, financial available-balance calculation) | **4 / 4 Passed** (0 skipped, 0 failed) |
| Debug APK Build | `gradle.bat assembleDebug --no-daemon` | Compiled Kotlin, Material 3 Compose UI, Firebase BoM `33.9.0` SDKs (`auth`, `firestore`, `storage`, `messaging`), Ktor client, generated `app-debug.apk` | **Passed** |

---

## 3. Blocked / Not Run Live Tests (Pending `mentora-883e8` Credentials)

The following live end-to-end tests require real project credentials (`FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `NEXT_PUBLIC_FIREBASE_*`, `EXPO_PUBLIC_FIREBASE_*`, and `android/app/google-services.json`) or external devices/browsers and remain **pending**:

1. **Live Cloud Firestore & Firebase Auth E2E:** Provisioning admin (`npm run provision:admin`), seeding (`npm run seed:firebase`), live email verification links, Google OAuth callback exchange, TOTP 2FA challenge, and cross-device Firestore `onSnapshot` / Android `addSnapshotListener` sync against `mentora-883e8`.
2. **Deployed Security Rules Simulator / Live Storage Transfers:** Live client-SDK enforcement tests against deployed `firestore.rules` and `storage.rules` for private file access (`teacher-documents`, `assignment-submissions`, `chat-attachments`). (Rules structure, entity coverage, and query scoping were audited statically and aligned.)
3. **Live Payment Gateways & Webhooks:** Live Razorpay test checkout modal + webhook event capture and Stripe Checkout redirect confirmation against external provider servers. (HMAC signature verification, idempotency, and webhook route handlers passed under Vitest.)
4. **Live Jitsi Classroom & Push Delivery:** Interactive WebRTC video/audio call inside a browser/device, plus real FCM/Expo Push notification delivery.
5. **Interactive Viewport & Device UI Walkthrough:** Real browser (desktop/tablet/mobile widths) and Android Emulator/Expo Go device manual interaction walkthroughs (hover, form submit, dark mode toggle, empty/loading transitions).

---

## 4. Fixed Issues Discovered During Audit

1. **Edge Middleware Runtime Crash (`HTTP 500` Across All Routes):**
   - *Cause:* [middleware.ts](file:///c:/Mentora/web/src/middleware.ts) imported `SESSION_COOKIE_NAME` and `decodeSessionCookieHint` from `@/lib/firebase/admin` and `@/lib/firebase/session`, dragging Node-only `firebase-admin` packages into the Next.js Edge Middleware bundle (`626 kB`), causing HTTP 500 at runtime.
   - *Fix:* Created Edge-safe [sessionHint.ts](file:///c:/Mentora/web/src/lib/firebase/sessionHint.ts) with zero Node/`firebase-admin` imports and rewired `middleware.ts` to use it (`39.7 kB` bundle; HTTP `200`/`307` verified via live server probe).
2. **Public Route Hijack Bug in Middleware Prefix Matching:**
   - *Cause:* `pathname.startsWith("/teacher")` matched public catalog routes `/teachers` and `/teachers/[id]`, redirecting public visitors to `/login`. Also fixed unconfigured protected dashboard pass-through so unauthenticated hits to `/student/*`, `/teacher/*`, and `/admin/*` immediately issue HTTP `307` redirects at the Edge.
   - *Fix:* Added path-boundary `matchesPrefix()` in [middleware.ts](file:///c:/Mentora/web/src/middleware.ts) and verified `/teachers` returns HTTP `200` while `/teacher/dashboard` returns HTTP `307`.
3. **Admin Registration Reject HTTP Status (`400` instead of `403`):**
   - *Cause:* [register/route.ts](file:///c:/Mentora/web/src/app/api/auth/register/route.ts) caught `sanitizePublicRegistrationRole("admin")` errors and returned `400`.
   - *Fix:* Mapped admin self-registration rejection explicitly to HTTP `403`.
4. **Firebase Storage Rule Folder Mismatch & Over-Broad Submission Read Rule:**
   - *Cause:* [storage.rules](file:///c:/Mentora/storage.rules) guarded `class-materials` instead of `learning-materials` (used by `STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX`, Web, Mobile, and Android), and allowed any signed-in user to read `assignment-submissions/{studentId}`.
   - *Fix:* Added `match /learning-materials/{teacherId}/{allPaths=**}` and restricted `assignment-submissions` reads strictly to the owning student, educators, or active administrators.
5. **Review Integrity Missing Completed-Status Check:**
   - *Cause:* `submitReviewAtomic` in [transactions.ts](file:///c:/Mentora/web/src/lib/firebase/transactions.ts) verified student ownership but not whether the booking was completed.
   - *Fix:* Added `if (booking.status !== "completed")` rejection (`400`), blocking reviews on pending, rejected, or cancelled sessions.
6. **Android Firebase Migration, Rule-Scoped Queries & API Contract Fixes:**
   - Replaced `SupabaseApi.kt` & `SupabaseRealtimeManager.kt` with [FirebaseRepository.kt](file:///c:/Mentora/android/app/src/main/java/com/mentora/app/data/remote/FirebaseRepository.kt), [FirebaseRealtimeManager.kt](file:///c:/Mentora/android/app/src/main/java/com/mentora/app/data/remote/FirebaseRealtimeManager.kt), and [MentoraFirebaseMessagingService.kt](file:///c:/Mentora/android/app/src/main/java/com/mentora/app/notifications/MentoraFirebaseMessagingService.kt).
   - Updated Firestore queries in Android to match `firestore.rules` constraints (`reviews` `is_hidden == false`, `refunds` filtered by `requested_by`/`teacher_id`, `assignments` student filter), corrected Android SDK `.document()`/`.exists()` calls, wired avatar/verification document uploads during signup in [AuthScreens.kt](file:///c:/Mentora/android/app/src/main/java/com/mentora/app/ui/screens/AuthScreens.kt), updated `AndroidManifest.xml` `.ui.MainActivity`, and aligned `/api/ai/chat` request/response JSON fields (`message`, `intent`, `messages`).
7. **Expo Go Session & UX Screen Fixes:**
   - Fixed leftover `session` destructuring in [\_layout.tsx](file:///c:/Mentora/mobile/src/app/_layout.tsx) to use Firebase `user` from `useAuth()`.
   - Cleaned orphaned block header in [explore.tsx](file:///c:/Mentora/mobile/src/app/(student)/explore.tsx) after adding inline `Payment Failed` retry recovery and `Booking Successful` cards.
8. **Web & Android Cross-Platform Build Fixes During Additional Screen Rollout:**
   - Added missing `next/link` import in [TeacherBookingWidget.tsx](file:///c:/Mentora/web/src/components/TeacherBookingWidget.tsx) for `/cancellation-policy`.
   - Updated nullable `ConnectivityManager` safe cast in [NetworkConnectivityMonitor.kt](file:///c:/Mentora/android/app/src/main/java/com/mentora/app/network/NetworkConnectivityMonitor.kt) so Kotlin debug compilation succeeds cleanly.

---

## 5. Remaining Limitations

1. **Credentials Required Before Live Execution:** Live Firebase Auth, Cloud Firestore, Storage, FCM, OAuth, and external payment/AI API calls require configuring environment variables and `google-services.json`. Until then, Android (`BuildConfig`) gracefully enters unconfigured setup-warning mode without crashing.
2. **ESLint Non-Blocking Warnings:** Six `@typescript-eslint/no-unused-vars` / `react-hooks/exhaustive-deps` warnings remain in `StudentCheckoutClient.tsx`, `StudentReviewsClient.tsx`, `PortalShell.tsx`, `ChatWorkspace.tsx`, and `LiveClassroomClient.tsx` (0 ESLint errors).
3. **Node 20 Notice & Android BuildConfig Fallback:** Expo CLI noted Node `v20.18.0` vs recommended `>=22.13.0`, though export succeeded completely; `android/app/build.gradle.kts` conditionally applies `com.google.gms.google-services` only when `google-services.json` is present.

---

## 6. Production Deployment Requirements (`mentora-883e8`)

1. **Firebase Console Configuration (`mentora-883e8`):**
   - Enable **Email/Password** and **Google** providers in Authentication; add production domain(s) to Authorized Domains.
   - Provision **Cloud Firestore** (default database) and **Firebase Storage**.
2. **Deploy Security Rules & Composite Indexes:**
   ```powershell
   cd c:\Mentora
   firebase deploy --only firestore:rules,firestore:indexes,storage --project mentora-883e8
   ```
3. **Configure Server & Client Secrets:**
   - **Web (`c:\Mentora\web\.env.local`):** Copy `.env.example`; populate `NEXT_PUBLIC_FIREBASE_*`, server-only `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `NEXT_PUBLIC_APP_URL`, Razorpay/Stripe secrets + webhook secrets, and optional server-only `GEMINI_API_KEY` / `OPENAI_API_KEY`.
   - **Expo Go (`c:\Mentora\mobile\.env`):** Copy `.env.example`; set `EXPO_PUBLIC_FIREBASE_*` and `EXPO_PUBLIC_WEB_API_URL` (HTTPS backend URL).
   - **Native Android (`c:\Mentora\android`):** Download `google-services.json` from Firebase Console for `com.mentora.app` into `c:\Mentora\android\app\google-services.json` and set `MENTORA_WEB_BASE_URL` in `android/gradle.properties`.
4. **Provision Admin & Initial Seed Data:**
   ```powershell
   cd c:\Mentora\web
   npm run provision:admin -- --email admin@mentora.edu --password "StrongAdminPassword!1" --name "Mentora Admin"
   npm run seed:firebase
   ```
5. **Payment Webhooks:** Configure live Razorpay webhook (`https://<domain>/api/payments/webhook`, header `x-razorpay-signature`) and Stripe webhook (`stripe-signature`).
