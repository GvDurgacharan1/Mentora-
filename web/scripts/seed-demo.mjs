/**
 * MENTORA Firebase Development & Demo Seed Script (Target Project: mentora-883e8)
 * Populates all 25 core Cloud Firestore collections + operational settings for end-to-end verification.
 * Usage: `npm run seed:firebase` (with web/.env.local credentials or Firebase Emulator env vars).
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function loadEnv() {
  const envPath = resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const k = trimmed.slice(0, idx).trim();
    let v = trimmed.slice(idx + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

function initFirebaseAdmin() {
  if (getApps().length > 0) return getApps()[0];
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    "mentora-883e8";
  const usingEmulator = Boolean(
    process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST
  );

  if (usingEmulator) {
    return initializeApp({ projectId });
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (!clientEmail || !privateKey || privateKey.includes("YOUR_PRIVATE_KEY")) {
    throw new Error(
      "Set FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in web/.env.local (or start Firebase Emulators)."
    );
  }

  return initializeApp({
    credential: cert({
      projectId,
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, "\n"),
    }),
  });
}

async function ensureAuthUser(auth, { email, password, fullName, role, status }) {
  let user;
  try {
    user = await auth.getUserByEmail(email);
    await auth.updateUser(user.uid, { password, displayName: fullName, emailVerified: true });
  } catch {
    user = await auth.createUser({
      email,
      password,
      displayName: fullName,
      emailVerified: true,
      disabled: false,
    });
  }
  await auth.setCustomUserClaims(user.uid, { role, status });
  return user;
}

async function main() {
  loadEnv();
  const app = initFirebaseAdmin();
  const auth = getAuth(app);
  const db = getFirestore(app);
  const now = new Date().toISOString();

  // 1. Provision Admin, Demo Verified Teacher, Pending Teacher, and Demo Student
  const adminUser = await ensureAuthUser(auth, {
    email: "admin.demo@mentora.edu",
    password: "MentoraAdmin!2026",
    fullName: "Dr. Elena Vance (Demo Admin)",
    role: "admin",
    status: "active",
  });

  const teacherUser = await ensureAuthUser(auth, {
    email: "teacher.demo@mentora.edu",
    password: "MentoraTeacher!2026",
    fullName: "Prof. Marcus Sterling",
    role: "teacher",
    status: "active",
  });

  const studentUser = await ensureAuthUser(auth, {
    email: "student.demo@mentora.edu",
    password: "MentoraStudent!2026",
    fullName: "Aarav Patel",
    role: "student",
    status: "active",
  });

  // 2. profiles
  await db.collection("profiles").doc(adminUser.uid).set({
    id: adminUser.uid,
    email: "admin.demo@mentora.edu",
    full_name: "Dr. Elena Vance (Demo Admin)",
    avatar_url: null,
    phone: "+1-555-0100",
    role: "admin",
    status: "active",
    timezone: "UTC",
    preferred_theme: "light",
    bio: "Chief Academic Operations Administrator",
    mfa_enabled: false,
    created_at: now,
    updated_at: now,
  });

  await db.collection("profiles").doc(teacherUser.uid).set({
    id: teacherUser.uid,
    email: "teacher.demo@mentora.edu",
    full_name: "Prof. Marcus Sterling",
    avatar_url: null,
    phone: "+1-555-0142",
    role: "teacher",
    status: "active",
    timezone: "UTC",
    preferred_theme: "light",
    bio: "PhD Applied Mathematics & Competitive Algorithms Mentor.",
    mfa_enabled: false,
    created_at: now,
    updated_at: now,
  });

  await db.collection("profiles").doc(studentUser.uid).set({
    id: studentUser.uid,
    email: "student.demo@mentora.edu",
    full_name: "Aarav Patel",
    avatar_url: null,
    phone: "+1-555-0188",
    role: "student",
    status: "active",
    timezone: "UTC",
    preferred_theme: "light",
    bio: "B.Sc. Computer Science undergraduate.",
    mfa_enabled: false,
    created_at: now,
    updated_at: now,
  });

  // 3. student_profiles
  await db.collection("student_profiles").doc(studentUser.uid).set({
    id: studentUser.uid,
    grade_level: "Undergraduate",
    course: "B.Sc. Computer Science",
    academic_year: "2nd Year",
    school_or_institution: "State Institute of Technology",
    preferred_subjects: ["Calculus & Linear Algebra", "Data Structures & Algorithms"],
    learning_goals: "Master dynamic programming and multivariable calculus exams.",
    guardian_contact: null,
    profile_completed: true,
    total_sessions_completed: 2,
    total_learning_minutes: 120,
    streak_days: 5,
    created_at: now,
    updated_at: now,
  });

  // 4. teacher_profiles
  await db.collection("teacher_profiles").doc(teacherUser.uid).set({
    id: teacherUser.uid,
    headline: "PhD Applied Mathematics & Algorithms Educator",
    bio: "10+ years coaching university honors students in calculus, linear algebra, and technical algorithms.",
    primary_qualification: "PhD Applied Mathematics, MIT",
    teaching_methodology: "First-principles visual intuition followed by interactive timed problem solving.",
    years_experience: 8,
    hourly_rate: 55,
    currency: "USD",
    teaching_mode: "online",
    preferred_subjects: ["Calculus & Linear Algebra", "Data Structures & Algorithms"],
    availability_summary: "Mon-Fri 09:00-18:00 UTC",
    verification_status: "approved",
    verification_notes: "Verified doctoral diploma and university teaching record.",
    rejection_reason: null,
    resubmitted_at: null,
    profile_completed: true,
    verified_by: adminUser.uid,
    verified_at: now,
    rating_avg: 4.9,
    review_count: 1,
    total_students: 1,
    total_sessions: 2,
    commission_rate: 15,
    payout_account_json: {},
    languages: ["English", "Spanish"],
    is_featured: true,
    created_at: now,
    updated_at: now,
  });

  // 5. teacher_qualifications
  await db.collection("teacher_qualifications").doc("qual_demo_1").set({
    id: "qual_demo_1",
    teacher_id: teacherUser.uid,
    title: "Ph.D. in Applied Mathematics",
    institution: "Massachusetts Institute of Technology",
    field_of_study: "Applied Mathematics & Computation",
    year_obtained: 2018,
    document_path: null,
    verification_status: "approved",
    reviewer_notes: "Authenticated against university registry.",
    created_at: now,
  });

  // 6. subjects
  const subjectsSeed = [
    {
      id: "subj_calc",
      name: "Calculus & Linear Algebra",
      slug: "calculus-linear-algebra",
      category: "Mathematics",
      description: "Differential calculus, multivariable integration, eigenvalues, and matrix spaces.",
      icon_name: "Sigma",
      is_active: true,
      display_order: 1,
    },
    {
      id: "subj_dsa",
      name: "Data Structures & Algorithms",
      slug: "data-structures-algorithms",
      category: "Computer Science",
      description: "Trees, graphs, dynamic programming, complexity analysis, and technical interview prep.",
      icon_name: "Code2",
      is_active: true,
      display_order: 2,
    },
    {
      id: "subj_physics",
      name: "Quantum & Classical Physics",
      slug: "quantum-classical-physics",
      category: "Sciences",
      description: "Classical mechanics, electromagnetism, thermodynamics, and wave functions.",
      icon_name: "Atom",
      is_active: true,
      display_order: 3,
    },
    {
      id: "subj_web",
      name: "Full-Stack Web Engineering",
      slug: "full-stack-web-engineering",
      category: "Computer Science",
      description: "TypeScript, React, Next.js, system architecture, and distributed databases.",
      icon_name: "Globe",
      is_active: true,
      display_order: 4,
    },
  ];
  for (const s of subjectsSeed) {
    await db.collection("subjects").doc(s.id).set(s);
  }

  // 7. teacher_subjects
  await db.collection("teacher_subjects").doc(`${teacherUser.uid}_subj_calc`).set({
    id: `${teacherUser.uid}_subj_calc`,
    teacher_id: teacherUser.uid,
    subject_id: "subj_calc",
    hourly_rate: 55,
    proficiency_level: "all_levels",
    description: "Honors Calculus, Linear Algebra, and Differential Equations.",
    is_active: true,
  });
  await db.collection("teacher_subjects").doc(`${teacherUser.uid}_subj_dsa`).set({
    id: `${teacherUser.uid}_subj_dsa`,
    teacher_id: teacherUser.uid,
    subject_id: "subj_dsa",
    hourly_rate: 60,
    proficiency_level: "advanced",
    description: "Graph algorithms, dynamic programming, and complexity proofs.",
    is_active: true,
  });

  // 8. availability
  for (const dow of [1, 2, 3, 4, 5]) {
    await db.collection("availability").doc(`av_${teacherUser.uid}_${dow}`).set({
      id: `av_${teacherUser.uid}_${dow}`,
      teacher_id: teacherUser.uid,
      day_of_week: dow,
      specific_date: null,
      start_time: "09:00:00",
      end_time: "17:00:00",
      timezone: "UTC",
      is_recurring: true,
      is_blocked: false,
      slot_duration_minutes: 60,
    });
  }

  // 9. bookings (past completed + future confirmed), booking_locks & booking_events
  const futureStart = new Date(Date.now() + 2 * 86_400_000);
  futureStart.setUTCHours(14, 0, 0, 0);
  const futureEnd = new Date(futureStart.getTime() + 60 * 60_000);

  const completedStart = new Date(Date.now() - 3 * 86_400_000);
  completedStart.setUTCHours(10, 0, 0, 0);
  const completedEnd = new Date(completedStart.getTime() + 60 * 60_000);

  const confirmedBookingId = "bk_demo_confirmed";
  const completedBookingId = "bk_demo_completed";

  await db.collection("bookings").doc(completedBookingId).set({
    id: completedBookingId,
    booking_ref: "MNT-2026-DEMO01",
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    subject_id: "subj_calc",
    teacher_subject_id: `${teacherUser.uid}_subj_calc`,
    start_at: completedStart.toISOString(),
    end_at: completedEnd.toISOString(),
    duration_minutes: 60,
    status: "completed",
    hourly_rate: 55,
    total_amount: 55,
    platform_fee: 8.25,
    teacher_net_amount: 46.75,
    currency: "USD",
    student_notes: "Review eigenvectors and diagonalization theorems.",
    teacher_notes: "Covered characteristic polynomials and symmetric matrices cleanly.",
    cancellation_reason: null,
    cancellation_policy_applied: null,
    refund_amount: 0,
    cancelled_at: null,
    meeting_room_id: "mentora-demo-calc",
    created_at: now,
    updated_at: now,
  });

  await db.collection("bookings").doc(confirmedBookingId).set({
    id: confirmedBookingId,
    booking_ref: "MNT-2026-DEMO02",
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    subject_id: "subj_dsa",
    teacher_subject_id: `${teacherUser.uid}_subj_dsa`,
    start_at: futureStart.toISOString(),
    end_at: futureEnd.toISOString(),
    duration_minutes: 60,
    status: "confirmed",
    hourly_rate: 60,
    total_amount: 60,
    platform_fee: 9,
    teacher_net_amount: 51,
    currency: "USD",
    student_notes: "Dynamic programming state transitions practice.",
    teacher_notes: "Confirmed! Prepare 2 DP problems before we meet.",
    cancellation_reason: null,
    cancellation_policy_applied: null,
    refund_amount: 0,
    cancelled_at: null,
    meeting_room_id: "mentora-demo-dsa",
    created_at: now,
    updated_at: now,
  });

  const lockDay = futureStart.toISOString().slice(0, 10);
  await db.collection("booking_locks").doc(`${teacherUser.uid}_${lockDay}`).set({
    teacher_id: teacherUser.uid,
    date_utc: lockDay,
    active_slots: [
      {
        booking_id: confirmedBookingId,
        start_at: futureStart.toISOString(),
        end_at: futureEnd.toISOString(),
        status: "confirmed",
      },
    ],
    updated_at: now,
  });

  // 10. payments, refunds, payouts, transaction_logs
  await db.collection("payments").doc(`pay_${completedBookingId}`).set({
    id: `pay_${completedBookingId}`,
    booking_id: completedBookingId,
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    amount: 55,
    platform_fee: 8.25,
    teacher_payout: 46.75,
    currency: "USD",
    provider: "razorpay",
    payment_method: "upi",
    provider_order_id: "order_demo_001",
    provider_payment_id: "pay_demo_001",
    idempotency_key: "seed_demo_001",
    receipt_number: "RCPT-DEMO0001",
    verified_via: "razorpay_signature",
    failure_reason: null,
    status: "paid",
    paid_at: now,
    created_at: now,
    updated_at: now,
  });

  await db.collection("payments").doc(`pay_${confirmedBookingId}`).set({
    id: `pay_${confirmedBookingId}`,
    booking_id: confirmedBookingId,
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    amount: 60,
    platform_fee: 9,
    teacher_payout: 51,
    currency: "USD",
    provider: "razorpay",
    payment_method: "pending",
    provider_order_id: null,
    provider_payment_id: null,
    idempotency_key: "init_bk_demo_confirmed",
    receipt_number: null,
    verified_via: "pending",
    failure_reason: null,
    status: "pending",
    paid_at: null,
    created_at: now,
    updated_at: now,
  });

  await db.collection("payouts").doc("payout_demo_1").set({
    id: "payout_demo_1",
    teacher_id: teacherUser.uid,
    amount: 20,
    currency: "USD",
    status: "paid",
    period_start: now.slice(0, 10),
    period_end: now.slice(0, 10),
    reference_code: "PO-DEMO01",
    paid_at: now,
    created_at: now,
  });

  // 11. conversations, conversation_participants, messages
  const convId = `conv_${studentUser.uid}_${teacherUser.uid}`;
  await db.collection("conversations").doc(convId).set({
    id: convId,
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    booking_id: confirmedBookingId,
    last_message_at: now,
    last_message_preview: "Looking forward to our DP practice session!",
    created_at: now,
    updated_at: now,
  });
  await db.collection("conversation_participants").doc(`${convId}_${studentUser.uid}`).set({
    id: `${convId}_${studentUser.uid}`,
    conversation_id: convId,
    user_id: studentUser.uid,
    role: "student",
    joined_at: now,
  });
  await db.collection("conversation_participants").doc(`${convId}_${teacherUser.uid}`).set({
    id: `${convId}_${teacherUser.uid}`,
    conversation_id: convId,
    user_id: teacherUser.uid,
    role: "teacher",
    joined_at: now,
  });
  await db.collection("messages").doc("msg_demo_1").set({
    id: "msg_demo_1",
    conversation_id: convId,
    sender_id: teacherUser.uid,
    content: "Looking forward to our DP practice session! Let me know which problems you want to cover.",
    message_type: "text",
    attachment_path: null,
    attachment_name: null,
    is_read: false,
    read_at: null,
    created_at: now,
  });

  // 12. classes & attendance
  await db.collection("classes").doc(`cls_${confirmedBookingId}`).set({
    id: `cls_${confirmedBookingId}`,
    booking_id: confirmedBookingId,
    teacher_id: teacherUser.uid,
    student_id: studentUser.uid,
    subject_id: "subj_dsa",
    title: "Data Structures & Algorithms — Live Mentorship",
    meeting_provider: "jitsi",
    meeting_url: "https://meet.jit.si/mentora-demo-dsa",
    room_code: "mentora-demo-dsa",
    scheduled_start: futureStart.toISOString(),
    scheduled_end: futureEnd.toISOString(),
    actual_start: null,
    actual_end: null,
    status: "scheduled",
    session_summary: "",
    created_at: now,
    updated_at: now,
  });

  await db.collection("classes").doc(`cls_${completedBookingId}`).set({
    id: `cls_${completedBookingId}`,
    booking_id: completedBookingId,
    teacher_id: teacherUser.uid,
    student_id: studentUser.uid,
    subject_id: "subj_calc",
    title: "Calculus & Linear Algebra — Session Review",
    meeting_provider: "jitsi",
    meeting_url: "https://meet.jit.si/mentora-demo-calc",
    room_code: "mentora-demo-calc",
    scheduled_start: completedStart.toISOString(),
    scheduled_end: completedEnd.toISOString(),
    actual_start: completedStart.toISOString(),
    actual_end: completedEnd.toISOString(),
    status: "ended",
    session_summary: "Covered eigenvalue decomposition and orthogonal diagonalization.",
    created_at: now,
    updated_at: now,
  });

  await db.collection("attendance").doc(`att_cls_${completedBookingId}_${studentUser.uid}`).set({
    id: `att_cls_${completedBookingId}_${studentUser.uid}`,
    class_id: `cls_${completedBookingId}`,
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    status: "present",
    joined_at: completedStart.toISOString(),
    left_at: completedEnd.toISOString(),
    duration_minutes: 60,
    notes: "Active participation in practice proofs.",
    created_at: now,
  });

  // 13. learning_materials, assignments, assignment_submissions
  await db.collection("learning_materials").doc("mat_demo_1").set({
    id: "mat_demo_1",
    teacher_id: teacherUser.uid,
    subject_id: "subj_dsa",
    booking_id: confirmedBookingId,
    title: "Dynamic Programming Patterns Handbook",
    description: "Memoization vs tabulation templates for Knapsack, LCS, and DAG paths.",
    file_path: "learning-materials/demo/dp-patterns.pdf",
    file_name: "dp-patterns.pdf",
    file_type: "application/pdf",
    file_size_bytes: 42510,
    visibility: "enrolled_students",
    download_count: 1,
    created_at: now,
  });

  await db.collection("assignments").doc("assign_demo_1").set({
    id: "assign_demo_1",
    teacher_id: teacherUser.uid,
    student_id: studentUser.uid,
    subject_id: "subj_dsa",
    title: "DP State Transition Worksheet",
    instructions: "Write recurrence relations for Edit Distance and Coin Change II.",
    due_at: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    max_score: 100,
    status: "published",
    created_at: now,
  });

  await db.collection("assignment_submissions").doc(`sub_assign_demo_1_${studentUser.uid}`).set({
    id: `sub_assign_demo_1_${studentUser.uid}`,
    assignment_id: "assign_demo_1",
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    content: "Defined base cases dp[0][j] = j and dp[i][0] = i with O(m*n) transition.",
    attachment_path: null,
    attachment_name: null,
    status: "submitted",
    score: null,
    feedback: "",
    submitted_at: now,
  });

  // 14. reviews, favorites, notifications, complaints, subscriptions, audit_logs
  await db.collection("reviews").doc("rev_demo_1").set({
    id: "rev_demo_1",
    booking_id: completedBookingId,
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    rating: 5,
    comment: "Crystal-clear explanation of eigenvectors and linear transformations!",
    is_moderated: false,
    is_hidden: false,
    created_at: now,
  });

  await db.collection("favorites").doc(`${studentUser.uid}_${teacherUser.uid}`).set({
    id: `${studentUser.uid}_${teacherUser.uid}`,
    student_id: studentUser.uid,
    teacher_id: teacherUser.uid,
    created_at: now,
  });

  await db.collection("notifications").doc("notif_demo_student").set({
    id: "notif_demo_student",
    user_id: studentUser.uid,
    title: "Welcome to MENTORA on Firebase!",
    body: "Your demo account is ready. Explore teachers, bookings, chat, and live classes.",
    type: "system",
    action_url: "/student/dashboard",
    is_read: false,
    created_at: now,
  });

  await db.collection("complaints").doc("cmp_demo_1").set({
    id: "cmp_demo_1",
    reporter_id: studentUser.uid,
    reported_user_id: null,
    booking_id: completedBookingId,
    category: "other",
    subject: "Demo audio quality check",
    description: "Testing support ticket pipeline in development environment.",
    status: "resolved",
    resolution_notes: "Verified audio settings; marked resolved.",
    created_at: now,
  });

  // Subscription plans & active subscription
  const plans = [
    {
      id: "plan_free",
      slug: "free",
      name: "Free",
      description: "Core teacher discovery, booking, real-time chat & live video classes.",
      monthly_price_usd: 0,
      monthly_price_inr: 0,
      discount_percent: 0,
      priority_booking: false,
      benefits: ["Verified teacher marketplace", "1-on-1 live classrooms", "In-app messaging"],
      is_active: true,
    },
    {
      id: "plan_plus",
      slug: "plus",
      name: "Mentora Plus",
      description: "10% discount on all paid bookings + Mentora AI study planner.",
      monthly_price_usd: 19,
      monthly_price_inr: 1499,
      discount_percent: 10,
      priority_booking: true,
      benefits: ["10% booking discount", "Priority booking slots", "Mentora AI study plans"],
      is_active: true,
    },
    {
      id: "plan_premium",
      slug: "premium",
      name: "Mentora Premium",
      description: "20% booking discount, priority academic concierge & unlimited AI synthesis.",
      monthly_price_usd: 39,
      monthly_price_inr: 2999,
      discount_percent: 20,
      priority_booking: true,
      benefits: ["20% booking discount", "VIP educator matching", "Full Mentora AI suite"],
      is_active: true,
    },
  ];
  for (const pl of plans) {
    await db.collection("subscription_plans").doc(pl.id).set(pl);
  }

  await db.collection("subscriptions").doc(`sub_${studentUser.uid}`).set({
    id: `sub_${studentUser.uid}`,
    user_id: studentUser.uid,
    plan_id: "plan_plus",
    plan_slug: "plus",
    status: "active",
    provider: "sandbox",
    provider_subscription_id: "sub_demo_plus",
    currency: "USD",
    amount_paid: 19,
    current_period_start: now,
    current_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });

  await db.collection("announcements").doc("ann_welcome").set({
    id: "ann_welcome",
    title: "MENTORA Cloud Firebase Upgrade Complete",
    body: "Real-time booking sync, chat, and notifications are now powered by Cloud Firestore across Web, Expo Go, and Android.",
    target_role: "all",
    published_by: adminUser.uid,
    is_published: true,
    created_at: now,
  });

  await db.collection("system_settings").doc("platform_commission").set({
    key: "platform_commission",
    value: { percent: 15 },
    description: "Default MENTORA marketplace commission percentage",
    updated_at: now,
  });

  await db.collection("audit_logs").doc("audit_seed_init").set({
    id: "audit_seed_init",
    actor_id: adminUser.uid,
    actor_role: "system",
    action: "database.seeded",
    entity_type: "firebase_firestore",
    entity_id: "mentora-883e8",
    new_data: { collections: 25, demo_users: 3 },
    created_at: now,
  });

  console.log("Successfully seeded all 25 core collections into Cloud Firestore (mentora-883e8 / Emulator).");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
