import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAdminAuth, mockAdminDb, mockAdminStorage, mockSession } = vi.hoisted(() => ({
  mockAdminAuth: { current: null as unknown },
  mockAdminDb: { current: null as unknown },
  mockAdminStorage: { current: null as unknown },
  mockSession: {
    current: {
      configured: true,
      uid: null as string | null,
      email: null as string | null,
      emailVerified: false,
      profile: null as Record<string, unknown> | null,
    },
  },
}));

vi.mock("@/lib/firebase/admin", () => ({
  getAdminAuth: vi.fn(() => mockAdminAuth.current),
  getAdminDb: vi.fn(() => mockAdminDb.current),
  getAdminStorage: vi.fn(() => mockAdminStorage.current),
  SESSION_COOKIE_NAME: "__mentora_session",
}));

vi.mock("@/lib/firebase/session", () => ({
  getVerifiedServerSession: vi.fn(async () => mockSession.current),
}));

import {
  canRoleAccessRoute,
  computeProfileCompletion,
  sanitizePublicRegistrationRole,
  validateEmailAndPassword,
  validateStudentRegistration,
  validateTeacherRegistration,
} from "@/lib/auth/validation";
import { roleHomePath } from "@/lib/auth/guards";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as verifyTeacherPost } from "@/app/api/admin/verify-teacher/route";
import { POST as resubmitTeacherPost } from "@/app/api/teacher/resubmit/route";
import type { Profile, StudentProfile, TeacherProfile } from "@/types/database";

function createTestDb(seed: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const store: Record<string, Record<string, Record<string, unknown>>> = structuredClone(seed);
  let autoId = 0;

  const colApi = (name: string) => {
    store[name] = store[name] || {};
    const makeDocRef = (id: string) => ({
      id,
      async get() {
        const d = store[name]?.[id];
        return { exists: Boolean(d), id, data: () => (d ? structuredClone(d) : undefined) };
      },
      async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
        store[name][id] = opts?.merge ? { ...(store[name][id] || {}), ...structuredClone(data) } : structuredClone(data);
      },
      async update(patch: Record<string, unknown>) {
        if (!store[name][id]) throw new Error(`Missing doc ${name}/${id}`);
        store[name][id] = { ...store[name][id], ...structuredClone(patch) };
      },
    });
    const makeQuery = (filters: Array<{ f: string; v: unknown }> = []) => ({
      where(f: string, _op: string, v: unknown) {
        return makeQuery([...filters, { f, v }]);
      },
      limit() {
        return makeQuery(filters);
      },
      async get() {
        const docs = Object.entries(store[name] || {})
          .filter(([, d]) => filters.every(({ f, v }) => d[f] === v))
          .map(([id, d]) => ({ id, data: () => structuredClone(d), ref: makeDocRef(id) }));
        return { empty: docs.length === 0, size: docs.length, docs };
      },
    });
    return {
      doc: (id?: string) => makeDocRef(id || `auto_${++autoId}`),
      where: (f: string, _op: string, v: unknown) => makeQuery([{ f, v }]),
      get: () => makeQuery().get(),
    };
  };

  return {
    store,
    collection: (name: string) => colApi(name),
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const tx = {
        get: (ref: { get: () => Promise<unknown> }) => ref.get(),
        set: (ref: { set: (d: Record<string, unknown>, o?: { merge?: boolean }) => Promise<void> }, d: Record<string, unknown>, o?: { merge?: boolean }) =>
          void ref.set(d, o),
        update: (ref: { update: (p: Record<string, unknown>) => Promise<void> }, p: Record<string, unknown>) =>
          void ref.update(p),
      };
      return fn(tx);
    },
  };
}

function makeBaseProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: "user-1",
    email: "user@mentora.edu",
    full_name: "Alice Student",
    avatar_url: "https://example.com/avatar.png",
    phone: "+1 555-0100",
    role: "student",
    status: "active",
    timezone: "UTC",
    preferred_theme: "system",
    bio: "",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("MENTORA Auth Validation & RBAC Rules", () => {
  it("blocks admin public self-registration and maps student/teacher cleanly", () => {
    expect(() => sanitizePublicRegistrationRole("admin")).toThrow("Admin accounts cannot be publicly self-registered.");
    expect(() => sanitizePublicRegistrationRole("ADMIN")).toThrow("Admin accounts cannot be publicly self-registered.");
    expect(sanitizePublicRegistrationRole("teacher")).toBe("teacher");
    expect(sanitizePublicRegistrationRole("student")).toBe("student");
    expect(sanitizePublicRegistrationRole("unknown")).toBe("student");
  });

  it("validates email and password constraints", () => {
    expect(validateEmailAndPassword("invalid", "Password123!")).toBe("Please enter a valid email address.");
    expect(validateEmailAndPassword("student@mentora.edu", "short")).toBe("Password must be at least 8 characters long.");
    expect(validateEmailAndPassword("student@mentora.edu", "StrongPass1!")).toBeNull();
  });

  it("validates all required Student onboarding fields", () => {
    const valid = {
      fullName: "Aarav Patel",
      email: "aarav@mentora.edu",
      phone: "+1-555-0199",
      password: "Password123!",
      schoolOrInstitution: "MIT",
      course: "B.S. Computer Science",
      gradeLevel: "Undergraduate",
      academicYear: "Junior (Year 3)",
      preferredSubjects: ["Data Structures & Algorithms"],
    };
    expect(validateStudentRegistration(valid)).toBeNull();
    expect(validateStudentRegistration({ ...valid, course: "  " })).toBe("Course / program is required.");
    expect(validateStudentRegistration({ ...valid, preferredSubjects: [] })).toBe(
      "Select at least one preferred subject."
    );
  });

  it("validates all required Teacher onboarding fields", () => {
    const valid = {
      fullName: "Dr. Elena Vance",
      email: "elena@mentora.edu",
      phone: "+1-555-0188",
      password: "Password123!",
      qualification: "Ph.D. in Mathematics",
      yearsExperience: 6,
      bio: "University calculus and linear algebra lecturer with structured weekly mentoring.",
      subjects: ["Calculus & Linear Algebra"],
      languages: ["English", "Spanish"],
      hourlyRate: 55,
      teachingMode: "hybrid" as const,
      availabilitySummary: "Mon-Fri 14:00-20:00 UTC",
    };
    expect(validateTeacherRegistration(valid)).toBeNull();
    expect(validateTeacherRegistration({ ...valid, bio: "Too short" })).toBe(
      "Professional biography must be at least 15 characters."
    );
    expect(validateTeacherRegistration({ ...valid, hourlyRate: 2 })).toBe("Hourly rate must be at least ₹5.");
    expect(validateTeacherRegistration({ ...valid, subjects: [] })).toBe("Select at least one teaching subject.");
  });

  it("computes profile completion percentages accurately for OAuth vs completed profiles", () => {
    const incompleteOAuthStudent = makeBaseProfile({ phone: null, avatar_url: null });
    const partialStudent: StudentProfile = {
      id: "user-1",
      grade_level: "",
      course: "",
      academic_year: "",
      learning_goals: "",
      preferred_subjects: [],
      school_or_institution: "",
      guardian_contact: null,
      total_sessions_completed: 0,
      total_learning_minutes: 0,
      streak_days: 0,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };
    const resIncomplete = computeProfileCompletion(incompleteOAuthStudent, partialStudent, null);
    expect(resIncomplete.percent).toBeLessThan(30);
    expect(resIncomplete.missingFields).toContain("Phone number");
    expect(resIncomplete.missingFields).toContain("College / School");

    const fullTeacher: TeacherProfile = {
      id: "user-1",
      headline: "Ph.D. Educator",
      bio: "Experienced mathematics professor.",
      primary_qualification: "Ph.D. Applied Math",
      years_experience: 8,
      hourly_rate: 60,
      currency: "USD",
      teaching_mode: "online",
      verification_status: "pending",
      verification_notes: null,
      verified_by: null,
      verified_at: null,
      rating_avg: 0,
      review_count: 0,
      total_students: 0,
      total_sessions: 0,
      commission_rate: 15,
      payout_account_json: {},
      languages: ["English"],
      is_featured: false,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };
    const resCompleteTeacher = computeProfileCompletion(
      makeBaseProfile({ role: "teacher" }),
      null,
      fullTeacher
    );
    expect(resCompleteTeacher.percent).toBe(100);
    expect(resCompleteTeacher.missingFields).toEqual([]);
  });

  it("enforces role-based routing boundaries", () => {
    expect(roleHomePath("student")).toBe("/student/dashboard");
    expect(roleHomePath("teacher")).toBe("/teacher/dashboard");
    expect(roleHomePath("admin")).toBe("/admin/dashboard");

    expect(canRoleAccessRoute("student", "/student/dashboard")).toBe(true);
    expect(canRoleAccessRoute("student", "/teacher/dashboard")).toBe(false);
    expect(canRoleAccessRoute("student", "/admin/dashboard")).toBe(false);

    expect(canRoleAccessRoute("teacher", "/teacher/profile")).toBe(true);
    expect(canRoleAccessRoute("teacher", "/student/dashboard")).toBe(false);
    expect(canRoleAccessRoute("teacher", "/admin/verification")).toBe(false);

    expect(canRoleAccessRoute("admin", "/admin/verification")).toBe(true);
    expect(canRoleAccessRoute("student", "/admin/login")).toBe(true);
  });
});

describe("MENTORA Firebase Auth & Verification API Route Authorization", () => {
  beforeEach(() => {
    mockAdminAuth.current = null;
    mockAdminDb.current = null;
    mockAdminStorage.current = null;
    mockSession.current = { configured: true, uid: null, email: null, emailVerified: false, profile: null };
  });

  it("POST /api/auth/register rejects role=admin with HTTP 403", async () => {
    mockAdminAuth.current = { createUser: vi.fn() };
    mockAdminDb.current = createTestDb();

    const fd = new FormData();
    fd.set("role", "admin");
    fd.set("fullName", "Attacker");
    fd.set("email", "attacker@mentora.edu");
    fd.set("password", "Password123!");

    const req = new Request("http://localhost:3000/api/auth/register", { method: "POST", body: fd });
    const res = await registerPost(req);
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toContain("Admin accounts cannot be publicly self-registered");
  });

  it("POST /api/auth/register creates Student Firebase Auth user, Custom Claims & Firestore docs", async () => {
    const db = createTestDb();
    const createUserSpy = vi.fn(async () => ({ uid: "stu-123" }));
    const claimsSpy = vi.fn(async () => undefined);
    mockAdminAuth.current = {
      createUser: createUserSpy,
      setCustomUserClaims: claimsSpy,
      generateEmailVerificationLink: vi.fn(async () => "https://mentora-883e8.firebaseapp.com/verify"),
      deleteUser: vi.fn(),
    };
    mockAdminDb.current = db;

    const badFd = new FormData();
    badFd.set("role", "student");
    badFd.set("fullName", "Alice");
    badFd.set("email", "alice@mentora.edu");
    badFd.set("phone", "555-0101");
    badFd.set("password", "Password123!");
    badFd.set("preferredSubjects", JSON.stringify([]));
    const badRes = await registerPost(new Request("http://localhost:3000/api/auth/register", { method: "POST", body: badFd }));
    expect(badRes.status).toBe(400);

    const fd = new FormData();
    fd.set("role", "student");
    fd.set("fullName", "Alice Student");
    fd.set("email", "alice@mentora.edu");
    fd.set("phone", "+1 555-0101");
    fd.set("password", "Password123!");
    fd.set("schoolOrInstitution", "Stanford University");
    fd.set("course", "Computer Science");
    fd.set("gradeLevel", "Undergraduate");
    fd.set("academicYear", "Year 2");
    fd.set("preferredSubjects", JSON.stringify(["Data Structures & Algorithms"]));

    const res = await registerPost(new Request("http://localhost:3000/api/auth/register", { method: "POST", body: fd }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.role).toBe("student");
    expect(json.needsEmailConfirmation).toBe(true);
    expect(createUserSpy).toHaveBeenCalledTimes(1);
    expect(claimsSpy).toHaveBeenCalledWith("stu-123", { role: "student", status: "active" });
    expect(db.store.profiles["stu-123"]?.role).toBe("student");
    expect(db.store.student_profiles["stu-123"]?.course).toBe("Computer Science");
  });

  it("POST /api/auth/register uploads verification document to Firebase Storage and marks Teacher pending", async () => {
    const db = createTestDb({
      subjects: { "sub-1": { id: "sub-1", name: "Calculus & Linear Algebra" } },
    });
    const saveSpy = vi.fn(async () => undefined);
    mockAdminAuth.current = {
      createUser: vi.fn(async () => ({ uid: "tch-123" })),
      setCustomUserClaims: vi.fn(async () => undefined),
      generateEmailVerificationLink: vi.fn(async () => "https://mentora-883e8.firebaseapp.com/verify"),
      deleteUser: vi.fn(),
    };
    mockAdminDb.current = db;
    mockAdminStorage.current = {
      bucket: () => ({
        name: "mentora-883e8.firebasestorage.app",
        file: () => ({ save: saveSpy, makePublic: vi.fn(async () => undefined) }),
      }),
    };

    const fd = new FormData();
    fd.set("role", "teacher");
    fd.set("fullName", "Dr. Sam");
    fd.set("email", "sam@mentora.edu");
    fd.set("phone", "555-0122");
    fd.set("password", "Password123!");
    fd.set("qualification", "Ph.D. Physics");
    fd.set("yearsExperience", "5");
    fd.set("bio", "Researcher and educator teaching university physics and calculus.");
    fd.set("subjects", JSON.stringify(["Calculus & Linear Algebra"]));
    fd.set("languages", "English");
    fd.set("hourlyRate", "50");
    fd.set("teachingMode", "online");
    fd.set("availabilitySummary", "Mon-Fri 09:00-17:00 UTC");
    fd.set("verificationDoc", new File(["pdf-bytes"], "diploma.pdf", { type: "application/pdf" }));

    const okRes = await registerPost(new Request("http://localhost:3000/api/auth/register", { method: "POST", body: fd }));
    const json = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(json.role).toBe("teacher");
    expect(json.status).toBe("pending_verification");
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(db.store.teacher_profiles["tch-123"]?.verification_status).toBe("pending");
    expect(Object.keys(db.store.teacher_qualifications || {}).length).toBe(1);
    expect(Object.keys(db.store.teacher_subjects || {}).length).toBe(1);
    expect(Object.keys(db.store.availability || {}).length).toBe(5);
  });

  it("POST /api/admin/verify-teacher enforces admin authorization and preserves resubmission login on rejection", async () => {
    const db = createTestDb({
      teacher_profiles: { "t-1": { id: "t-1", verification_status: "pending" } },
      profiles: { "t-1": { id: "t-1", role: "teacher", status: "pending_verification" } },
    });
    const claimsSpy = vi.fn(async () => undefined);
    mockAdminDb.current = db;
    mockAdminAuth.current = { setCustomUserClaims: claimsSpy };

    // 1. Unauthenticated -> 401
    const unauth = await verifyTeacherPost(
      new Request("http://localhost:3000/api/admin/verify-teacher", {
        method: "POST",
        body: JSON.stringify({ teacherId: "t-1", decision: "approved" }),
      })
    );
    expect(unauth.status).toBe(401);

    // 2. Non-admin student -> 403
    mockSession.current = {
      configured: true,
      uid: "stu-1",
      email: "stu@mentora.edu",
      emailVerified: true,
      profile: { id: "stu-1", role: "student", status: "active" },
    };
    const forbidden = await verifyTeacherPost(
      new Request("http://localhost:3000/api/admin/verify-teacher", {
        method: "POST",
        body: JSON.stringify({ teacherId: "t-1", decision: "approved" }),
      })
    );
    expect(forbidden.status).toBe(403);

    // 3. Active admin without rejection reason -> 400; with reason -> updates Firestore + claims
    mockSession.current = {
      configured: true,
      uid: "adm-1",
      email: "admin@mentora.edu",
      emailVerified: true,
      profile: { id: "adm-1", role: "admin", status: "active" },
    };

    const missingReason = await verifyTeacherPost(
      new Request("http://localhost:3000/api/admin/verify-teacher", {
        method: "POST",
        body: JSON.stringify({ teacherId: "t-1", decision: "rejected", reason: "   " }),
      })
    );
    expect(missingReason.status).toBe(400);

    const rejectRes = await verifyTeacherPost(
      new Request("http://localhost:3000/api/admin/verify-teacher", {
        method: "POST",
        body: JSON.stringify({ teacherId: "t-1", decision: "rejected", reason: "Diploma image blurry" }),
      })
    );
    expect(rejectRes.status).toBe(200);
    expect(db.store.teacher_profiles["t-1"]?.verification_status).toBe("rejected");
    expect(db.store.teacher_profiles["t-1"]?.rejection_reason).toBe("Diploma image blurry");
    expect(db.store.profiles["t-1"]?.status).toBe("rejected");
    expect(claimsSpy).toHaveBeenCalledWith("t-1", { role: "teacher", status: "rejected" });
  });

  it("POST /api/teacher/resubmit restricts access to teachers and updates Firestore verification state", async () => {
    const db = createTestDb({
      teacher_profiles: { "tch-1": { id: "tch-1", verification_status: "rejected" } },
      profiles: { "tch-1": { id: "tch-1", role: "teacher", status: "pending_verification" } },
    });
    const claimsSpy = vi.fn(async () => undefined);
    mockAdminDb.current = db;
    mockAdminAuth.current = { setCustomUserClaims: claimsSpy };

    mockSession.current = {
      configured: true,
      uid: "stu-1",
      email: "stu@mentora.edu",
      emailVerified: true,
      profile: { id: "stu-1", role: "student", status: "active" },
    };
    const forbidden = await resubmitTeacherPost(
      new Request("http://localhost:3000/api/teacher/resubmit", {
        method: "POST",
        body: JSON.stringify({ headline: "Test" }),
      })
    );
    expect(forbidden.status).toBe(403);

    mockSession.current = {
      configured: true,
      uid: "tch-1",
      email: "tch@mentora.edu",
      emailVerified: true,
      profile: { id: "tch-1", role: "teacher", status: "pending_verification" },
    };
    const ok = await resubmitTeacherPost(
      new Request("http://localhost:3000/api/teacher/resubmit", {
        method: "POST",
        body: JSON.stringify({ headline: "Senior Educator", bio: "Updated bio text...", qualification: "M.Sc." }),
      })
    );
    expect(ok.status).toBe(200);
    expect(db.store.teacher_profiles["tch-1"]?.verification_status).toBe("pending");
    expect(db.store.teacher_profiles["tch-1"]?.headline).toBe("Senior Educator");
    expect(claimsSpy).toHaveBeenCalledWith("tch-1", { role: "teacher", status: "pending_verification" });
  });
});
