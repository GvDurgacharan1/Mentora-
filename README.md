# MENTORA — Smart Student-Teacher Booking Platform

**Tagline:** Learn Better. Connect Smarter. Grow Together.

> "A Smart Student-Teacher Booking Platform for Seamless Learning, Real-Time Interaction, and Personalized Academic Support."

MENTORA consists of three client applications backed by **one shared Google Firebase backend (`mentora-883e8`: Firebase Authentication, Cloud Firestore, Firebase Storage, Firebase Cloud Messaging) and Next.js transactional server endpoints**:

1. **Web Application (`web/`)** — Next.js 15, React, TypeScript, Tailwind CSS v4, Lucide Icons (`lucide-react`).
2. **Expo Go Mobile App (`mobile/`)** — Expo SDK 55 / React Native, TypeScript, Expo Router, native date/time pickers, native document/camera pickers, and Lucide Icons (`lucide-react-native`). Opens directly in **Expo Go** on Android/iOS.
3. **Native Android App (`android/`)** — Kotlin, Jetpack Compose, Material 3, Firebase Android BoM (`firebase-auth`, `firebase-firestore`, `firebase-storage`, `firebase-messaging`), Ktor, EncryptedSharedPreferences, native `DatePickerDialog`/`TimePickerDialog`, and NotificationCompat.

---

## Repository Structure

```text
c:\Mentora\
├── .firebaserc                      # Targets Firebase Console project mentora-883e8
├── firebase.json                    # Firestore rules/indexes, Storage rules & local emulator ports
├── firestore.rules                  # Strict participant, teacher-verification & admin security rules
├── firestore.indexes.json           # Composite Firestore indexes for filtered queries
├── storage.rules                    # Scoped Firebase Storage rules (private docs vs public avatars)
├── docs/
│   ├── ARCHITECTURE.md              # Shared Firebase backend, booking lock transactions & security architecture
│   ├── SCREENS_AND_ROUTES.md        # Complete inventory of Public, Student, Teacher, Admin screens
│   └── FINAL_AUDIT_AND_TEST_REPORT.md # Backend, database, security, functional & UI audit results
├── web/                             # Next.js web portal, SSR session cookies & server API routes
├── mobile/                          # Expo Go React Native application
└── android/                         # Kotlin + Jetpack Compose native Android project
```

---

## 1. Shared Google Firebase Setup (`mentora-883e8`)

1. Open [Firebase Console (`mentora-883e8`)](https://console.firebase.google.com/project/mentora-883e8/overview).
2. Enable **Authentication → Sign-in method**:
   - Enable **Email/Password**.
   - Optionally enable **Google** OAuth and register authorized redirect domains (`localhost` and your production domain).
3. Enable **Cloud Firestore**, **Firebase Storage**, and **Cloud Messaging (FCM)**.
4. Deploy security rules and composite indexes from `c:\Mentora`:
   ```powershell
   cd c:\Mentora
   firebase deploy --only firestore:rules,firestore:indexes,storage --project mentora-883e8
   ```
   *(Or test locally with the Firebase Emulator Suite via `firebase emulators:start`.)*
5. Generate a server-only Service Account key in **Project Settings → Service Accounts → Generate New Private Key**, and set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` in `web/.env.local`.
6. **Provision Admin Account (Server CLI):** Admin accounts cannot self-register. Run:
   ```powershell
   cd c:\Mentora\web
   npm run provision:admin -- --email admin@mentora.edu --password "StrongAdminPassword!1" --name "Mentora Admin"
   ```
   Admins use the shared `/login` page; after Firebase verifies their active admin role, they are sent to the admin dashboard. Legacy `/admin/login` links redirect to the shared sign-in page. Admins can enable optional TOTP/authenticator 2FA in Settings.
7. **Seed Subjects, Subscription Plans & Development Demo Users:**
   ```powershell
   cd c:\Mentora\web
   npm run seed:firebase
   ```

---

## 2. Web Application (`c:\Mentora\web`)

### Environment Variables
Copy `web/.env.example` to `web/.env.local`:
```env
NEXT_PUBLIC_FIREBASE_API_KEY=YOUR_FIREBASE_WEB_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=mentora-883e8.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=mentora-883e8
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=mentora-883e8.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=YOUR_MESSAGING_SENDER_ID
NEXT_PUBLIC_FIREBASE_APP_ID=YOUR_FIREBASE_APP_ID

# Server-Only Firebase Admin SDK Credentials
FIREBASE_PROJECT_ID=mentora-883e8
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=

NEXT_PUBLIC_APP_URL=http://localhost:3000

# Optional Razorpay & Stripe test mode keys
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
NEXT_PUBLIC_RAZORPAY_KEY_ID=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=

# Video classroom domain
NEXT_PUBLIC_JITSI_DOMAIN=meet.jit.si

# Optional Server-Only AI Keys (never prefix with NEXT_PUBLIC_)
MENTORA_AI_ENABLED=true
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
```

### Install, Run & Verify
```powershell
cd c:\Mentora\web
npm install
npm run dev
npx tsc --noEmit
npm test
npm run lint
npm run build
```

---

## 3. Expo Go Mobile Application (`c:\Mentora\mobile`)

### Environment Variables
Copy `mobile/.env.example` to `mobile/.env`:
```env
EXPO_PUBLIC_FIREBASE_API_KEY=YOUR_FIREBASE_WEB_API_KEY
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=mentora-883e8.firebaseapp.com
EXPO_PUBLIC_FIREBASE_PROJECT_ID=mentora-883e8
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=mentora-883e8.firebasestorage.app
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=YOUR_MESSAGING_SENDER_ID
EXPO_PUBLIC_FIREBASE_APP_ID=YOUR_FIREBASE_APP_ID
# Leave empty to use the Expo LAN host on port 3000. Set a reachable backend URL for tunnels or releases.
EXPO_PUBLIC_WEB_API_URL=
```

### Run on Android / iOS via Expo Go
Start the web development server first. Use Node.js 22.13 or newer for Expo SDK 58.
```powershell
cd c:\Mentora\mobile
npm install
npx expo start
```
Scan the QR code in **Expo Go** (ensure your phone and PC share Wi-Fi or run `npx expo start --tunnel`), or verify Android JS bundle export via `npx expo export --platform android`.

---

## 4. Native Kotlin + Jetpack Compose Android App (`c:\Mentora\android`)

### Configuration
1. Download `google-services.json` from Firebase Console (`mentora-883e8`) for package `com.mentora.app` and place it at `c:\Mentora\android\app\google-services.json`.
   *(Or provide `MENTORA_FIREBASE_API_KEY`, `MENTORA_FIREBASE_APP_ID`, and `MENTORA_FIREBASE_MESSAGING_SENDER_ID` in `android/gradle.properties`.)*
2. Configure `MENTORA_WEB_BASE_URL` in `android/gradle.properties` (`http://10.0.2.2:3000` for Android Emulator or your LAN/HTTPS backend URL for physical devices).

### Test & Build Debug APK
```powershell
cd c:\Mentora\android
gradle testDebugUnitTest assembleDebug --no-daemon
```

---

## 5. Security & Verification Summary

- **Separate Onboarding & Custom Claims:** Students register at `/register/student` and teachers at `/register/teacher` via `/api/auth/register`. `sanitizePublicRegistrationRole()` rejects any client `admin` role claim, and Firebase Custom Claims (`{ role, status }`) plus server Firestore `profiles` lookups guard all protected APIs.
- **Double-Booking Prevention (`booking_locks`):** `createBookingAtomic` and `rescheduleBookingAtomic` use Cloud Firestore `db.runTransaction()` locking per-teacher per-UTC-day `booking_locks/{teacherId}_{YYYY-MM-DD}` documents alongside live `bookings` overlap validation, guaranteeing concurrent booking attempts serialize safely (`409 Conflict`).
- **Firestore & Storage Isolation:** `firestore.rules` and `storage.rules` restrict private documents (`teacher-documents`, `assignment-submissions`, `chat-attachments`, `payments`, `refunds`, `payouts`, `audit_logs`, `transaction_logs`) exclusively to authorized owners, participants, or active admins (`isActiveAdmin()`).
- **Financial Security & Immutable Audit Ledger:** Payments support **Razorpay** (INR/UPI/Cards/NetBanking) and optional **Stripe** (USD) verified via server-side HMAC-SHA256 signatures (`/api/payments/razorpay/verify`, `/api/payments/webhook`, `/api/payments/stripe/confirm`), idempotency keys, and append-only `transaction_logs` (`allow write: if false;` from clients).
- **Cross-Platform Realtime:** Web, Expo Go, and Kotlin Android subscribe to Cloud Firestore realtime `onSnapshot` / `addSnapshotListener` updates and push alerts (FCM + Expo Push) for bookings, messages, classes, and notifications.
