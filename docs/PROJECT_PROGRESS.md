# MENTORA — Project Progress & Engineering Review Document

**Role:** Lead Project Manager & Senior Engineering Reviewer  
**Last Reviewed:** 2026-12-10  
**Shared Backend:** Google Firebase (`mentora-883e8`: Firebase Auth, Cloud Firestore, Firebase Storage, FCM) + Next.js Server API Routes (`web/src/app/api/**`)

---

## 1. Module Status & Testing Tracker

| Module | Status | Testing | Notes & Observed Coverage |
| :--- | :--- | :--- | :--- |
| Authentication | Complete | Pass (Offline Unit/API + HTTP Probe) / Live Auth Pending | Firebase Auth (Email/Password, Verification, Google OAuth, Forgot/Reset Password, TOTP MFA on Web), `/api/auth/register`, `/api/auth/session`, dedicated `Onboarding` tour, `Account Suspended` route/screen across Web, Android, and Expo Go, plus Edge session hint & role guards verified in `auth.test.ts` (11/11) and HTTP probe (`200`/`307`). |
| Student | Complete | Pass (Offline Builds, Tests & HTTP Probe) / Live DB Pending | Web App Router routes + 6 Expo Go tabs + Android `StudentScreens.kt` implemented, including `No teachers found` filter reset CTA, `No upcoming classes`, `No messages yet`, global `Internet Disconnected` banner, `Help Centre`, `Privacy Policy`, `Terms`, and `Cancellation Policy`. |
| Teacher | Complete | Pass (Offline Builds & Checks) / Live DB Pending | Registration with document upload, 3-step `Pending Verification` progress tracker & `Rejected` resubmission workflow (`/api/teacher/resubmit`), availability windows, subjects, classes, materials, assignments, earnings & payouts complete across Web, Mobile, Android. |
| Admin | Complete | Pass (Admin API Audit 5/5) / Live DB Pending | 18 Web admin pages, shared role-checked `/login` (no self-register; legacy `/admin/login` redirects), teacher verification decisions + signed private doc viewer, user status moderation (`suspended` redirects cleanly to `/account-suspended`), subjects CRUD, payouts, refunds, complaints, review moderation, announcements, CMS, settings, audit logs & CSV export. |
| Booking | Complete | Pass (Concurrency & Slot Audit 9/9) / Live DB Pending | Atomic double-booking prevention via `booking_locks/{teacherId}_{YYYY-MM-DD}`, timezone conversion, tiered cancellation policy, rescheduling, no-show marking, plus explicit `Booking Successful`, `Booking Cancelled`, and `Payment Failed` retry/recovery screens across Web, Android & Expo Go. |
| Messaging | Complete | Pass (Comms Audit) / Live Realtime Pending | 1-to-1 student-teacher chat, unread counts, read receipts, typing indicator, `No messages yet` empty state, attachment uploads to `chat-attachments` via Firestore snapshots & Storage across Web, Expo Go, Android. |
| Live Classes | Complete | Pass (Class Access Token Audit) / Live Video Pending | Booking-scoped HMAC classroom access (`/api/classes/[id]/access`), Jitsi Meet launch/embed, start/complete class transactions, attendance logging, teacher session summary feedback. |
| Payments | Complete | Pass (Finance & Webhook Audit 7/7) / Live Gateway Pending | Razorpay (INR/UPI/Card/NetBanking HMAC verification) + Stripe Checkout + Sandbox mode, `/api/payments/webhook`, `/api/payments/[id]/receipt`, subscriptions (Free/Plus/Premium), refunds & payouts, plus dedicated `Booking Successful` & `Payment Failed` gateway retry flows across Web, Android, and Expo Go. |
| AI | Complete (Scoped Features) | Pass (AI Route Audit 4/4) / Live LLM Pending | Smart Teacher Recommendation (grounded in approved Firestore teachers only), AI Study Chat (`ai_chat_messages`), Personalized Study Plans (`ai_study_plans`), Post-Class Revision (`ai_learning_objectives`), server-only API keys, optional toggle. Completion certificates excluded per scope confirmation. |
| Android | Complete | Pass (Gradle `4/4` Unit Tests + Debug APK + Expo Hermes Bundle) / Live Device Pending | Native Kotlin + Jetpack Compose + Material 3 (zero WebView), Firebase BoM `33.9.0`, `ConnectivityManager` offline monitor, `OnboardingScreen`, `AccountSuspendedScreen`, `LegalAndHelpDialog`, `BookingOutcomeDialogs`, plus Expo Go (`3756` modules) verified cleanly. |
| Security | Complete | Pass (Security Audit 44/44 Vitest + Edge HTTP Redirects) / Deployed Rules Live Test Pending | `firestore.rules` (25 canonical entities + locks), `storage.rules` (`teacher-documents`, `learning-materials`, `assignment-submissions`, `chat-attachments`), server-side admin & participant checks, zero client secret leakage verified. |

---

## 2. Architecture & 7-Point Engineering Inspection Findings

1. **Existing Files & Architecture:** Three separate clients (`web/` Next.js 15 TypeScript, `mobile/` Expo Router, `android/` Kotlin + Jetpack Compose) connected to Google Firebase (`mentora-883e8`) and Next.js App Router API endpoints (`firebase-admin` transactions).
2. **Resolved Product Decisions:**
   - Confirmed **Google Firebase (`mentora-883e8`)** remains the unified backend across Web, Native Android, and Expo Go (superseding legacy Supabase reference notes).
   - Confirmed implementation of all **15 missing UX/operational screens** (`Onboarding`, `No teachers found`, `Booking successful`, `Booking cancelled`, `Payment failed`, `Teacher pending verification`, `Teacher rejected`, `No upcoming classes`, `No messages`, `Internet disconnected`, `Account suspended`, `Privacy policy`, `Terms and conditions`, `Cancellation policy`, `Help centre`), with Completion Certificates deferred out of current scope.
3. **Completed Modules & Screenshot Parity Status:** All core MVP, Version 2, Version 3 AI features, and all 15 additional UX/operational screens are implemented and verified across Web, Native Kotlin Android, and Expo Go without WebView on Android or hardcoded production stats.
4. **Issues Found & Resolved During Final Verification:**
   - Edge Middleware crash & `/teachers` prefix guard (`sessionHint.ts`, `middleware.ts`), `admin` `403` signup enforcement, `storage.rules` folder/read scoping, review completed-status lock (`transactions.ts`).
   - Missing `Link` import in [TeacherBookingWidget.tsx](file:///c:/Mentora/web/src/components/TeacherBookingWidget.tsx) fixed.
   - Orphaned block header in Expo Go [explore.tsx](file:///c:/Mentora/mobile/src/app/(student)/explore.tsx) removed.
   - Kotlin smart-cast error in [NetworkConnectivityMonitor.kt](file:///c:/Mentora/android/app/src/main/java/com/mentora/app/network/NetworkConnectivityMonitor.kt) fixed.
5. **Database Connections & Live Testing Readiness:** Live Firebase integration tests require populating `web/.env.local`, `mobile/.env`, and `android/app/google-services.json` (`Test-Path` = `False` at handoff) plus deploying `firestore.rules`, `firestore.indexes.json`, and `storage.rules` to `mentora-883e8`.
