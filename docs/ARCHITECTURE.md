# MENTORA Platform Architecture

**Tagline:** Learn Better. Connect Smarter. Grow Together.  
**Title:** A Smart Student-Teacher Booking Platform for Seamless Learning, Real-Time Interaction, and Personalized Academic Support.

## 1. Multi-Platform Monorepo Structure

```text
c:\Mentora\
├── .firebaserc                      # Firebase project alias (mentora-883e8)
├── firebase.json                    # Firestore rules, indexes, Storage rules, Emulator ports
├── firestore.rules                  # Declarative RBAC & participant isolation security rules
├── firestore.indexes.json           # Composite indexes across bookings, messages, payouts, reviews
├── storage.rules                    # Bucket-level access control for docs, materials, chat attachments
├── docs/                            # Architecture, screen inventory & final audit report
├── web/                             # Next.js 15 App Router + React + TypeScript + Tailwind CSS
├── mobile/                          # Expo (React Native + TypeScript + Expo Router) for Expo Go
└── android/                         # Native Kotlin + Jetpack Compose + Material 3 Android app
```

## 2. Shared Backend Architecture (Google Firebase `mentora-883e8` + Next.js Server API Layer)

All three client applications (`web/`, `mobile/`, `android/`) connect to **one shared Google Firebase project (`mentora-883e8`)** covering Firebase Authentication, Cloud Firestore, Firebase Storage, and Firebase Cloud Messaging (FCM), backed by server-side Firebase Admin SDK Route Handlers in `web/src/app/api/**` for ACID transactions, cryptographic payment verification, private document signing, and administrator operations.

### Canonical 25 Cloud Firestore Entities (+ Operational Collections)
1. `profiles`
2. `student_profiles`
3. `teacher_profiles`
4. `teacher_qualifications`
5. `subjects`
6. `teacher_subjects`
7. `availability`
8. `bookings`
9. `payments`
10. `refunds`
11. `payouts`
12. `conversations`
13. `conversation_participants`
14. `messages`
15. `classes`
16. `attendance`
17. `learning_materials`
18. `assignments`
19. `assignment_submissions`
20. `reviews`
21. `favorites`
22. `notifications`
23. `complaints`
24. `subscriptions`
25. `audit_logs`

Additional operational, concurrency-lock, and AI collections: `booking_locks`, `booking_events`, `transaction_logs`, `teacher_verification_history`, `subscription_plans`, `announcements`, `system_settings`, `push_tokens`, `ai_chat_messages`, `ai_study_plans`, `ai_learning_objectives`, `contact_messages`.

### Security & Role Enforcement
1. **Authentication:** Firebase Authentication (Email/Password, Email Verification, Google OAuth, Password Reset) + HttpOnly session cookies (`__mentora_session`) on Web and Firebase ID Bearer tokens on Expo Go / Android.
2. **Role Separation:**
   - Public registration exposes separate Student (`/register/student`) and Teacher (`/register/teacher`) flows calling `/api/auth/register`.
   - Admin registration is disabled publicly (`sanitizePublicRegistrationRole()` throws HTTP `403` for `admin`). Admins are provisioned solely via CLI (`npm run provision:admin`) and verified via `requireActiveAdmin()`.
   - Custom claims (`role`, `status`) and `firestore.rules` (`isActiveAdmin()`, field-immutability guards on `profiles.role`, `profiles.status`, and `teacher_profiles.verification_status`) prevent privilege escalation.
3. **Database & Storage Security Rules:** `firestore.rules` enforces participant-only reads on `bookings`, `payments`, `refunds`, `payouts`, `conversations`, `conversation_participants`, `messages`, `classes`, `attendance`, and `assignment_submissions`; owner-only writes on `favorites`, `push_tokens`, and `ai_*`; and server-only writes (`allow write: if false`) on `payments`, `refunds`, `payouts`, `audit_logs`, `transaction_logs`, `booking_locks`, `booking_events`, and `subscriptions`.

### Double-Booking Prevention & Atomic Bookings
1. **Deterministic Per-Day Slot Locks (`booking_locks/{teacherId}_{YYYY-MM-DD}`):** Every `createBookingAtomic` and `rescheduleBookingAtomic` execution runs inside `db.runTransaction()`. Before creating or rescheduling a booking, the transaction reads `booking_locks/{teacherId}_{day}` for each UTC day spanned by `[start_at, end_at)` and checks interval overlap (`startA < endB && endA > startB`) against active lock entries (`pending`, `confirmed`, `rescheduled`).
2. **Availability Compatibility:** Server code checks teacher `availability` windows and blocked date exceptions before acquiring the lock.
3. **Concurrency Guarantee:** Concurrent Firestore transactions reading/writing the same `booking_locks/{teacherId}_{day}` document automatically serialize and retry on contention—so the first booking wins cleanly while conflicting concurrent attempts throw `DomainTransactionError(..., 409)`.

### Realtime Sync Across Web, Expo Go, and Kotlin Android
- **Messaging & Notifications:** Web and Expo Go use Firebase JS SDK `onSnapshot`; Native Android uses `FirebaseFirestore.addSnapshotListener` via `FirebaseRealtimeManager` plus FCM (`MentoraFirebaseMessagingService`).
- **Bookings & Classes:** Status updates (confirm, reject, cancel, reschedule, live class start/complete) propagate instantly across all connected clients.

### Live Video & Payment Processing
- **Video Classes:** Each confirmed booking creates a `classes` room (`mentora-<booking_short_id>-<token>`) with signed HMAC access tokens verified by `/api/classes/[id]/access` and attendance completion logged atomically via `/api/classes/[id]/complete`.
- **Payments:** Supports Razorpay (INR/UPI/Cards/NetBanking) and optional Stripe (USD) with HMAC-SHA256 signature verification, webhook signature validation (`/api/payments/webhook`), idempotency keys (`idempotency_key`), and append-only `transaction_logs`.

## 3. Firebase Storage Folders (`storage.rules`)
- `avatars/{userId}/*` (public read, owner/admin write)
- `teacher-documents/{teacherId}/*` (private, owner teacher & active admin only; served via signed URLs)
- `learning-materials/{teacherId}/*` (authenticated signed-in read, teacher/admin write)
- `assignment-submissions/{studentId}/*` (owner student, teacher, or admin only)
- `chat-attachments/{convId}/*` (authenticated participant read/write; verified against Firestore `conversations` participants)

## 4. Brand & Design Tokens
- **Primary (Deep Navy):** `#0F172A` / `#1E3A8A`
- **Secondary (Royal Blue):** `#2563EB`
- **Accent Purple:** `#7C3AED`
- **Accent Cyan:** `#06B6D4`
- **Background Light:** `#FFFFFF` / `#F0F7FF`
- **Background Dark:** `#070B14` / `#0F172A`
- **Semantic:** Success `#10B981`, Warning `#F59E0B`, Error `#EF4444`
- **Icons:** Lucide icons consistently across Web (`lucide-react`), Expo Go (`lucide-react-native`), and Android Compose.
