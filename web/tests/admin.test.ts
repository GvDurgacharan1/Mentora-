import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAdminDb, mockAdminAuth, mockSession, mockSignedUrl } = vi.hoisted(() => ({
  mockAdminDb: { current: null as unknown },
  mockAdminAuth: {
    current: {
      setCustomUserClaims: vi.fn(async () => undefined),
      updateUser: vi.fn(async () => undefined),
      getUserByEmail: vi.fn(async () => {
        const err = new Error("User not found") as Error & { code?: string };
        err.code = "auth/user-not-found";
        throw err;
      }),
      createUser: vi.fn(async ({ email }: { email: string }) => ({
        uid: `uid_${email.replace(/[^a-z0-9]/gi, "_")}`,
        email,
      })),
      deleteUser: vi.fn(async () => undefined),
    } as unknown,
  },
  mockSession: {
    current: {
      configured: true,
      uid: null as string | null,
      email: null as string | null,
      emailVerified: true,
      profile: null as Record<string, unknown> | null,
    },
  },
  mockSignedUrl: vi.fn(),
}));

vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: vi.fn(() => mockAdminDb.current),
  getAdminAuth: vi.fn(() => mockAdminAuth.current),
  getAdminStorage: vi.fn(() => ({})),
}));

vi.mock("@/lib/firebase/session", () => ({
  getVerifiedServerSession: vi.fn(async () => mockSession.current),
  createPrivateStorageSignedUrl: mockSignedUrl,
}));

import { GET as adminUsersGet, PATCH as adminUsersPatch } from "@/app/api/admin/users/route";
import { GET as adminTeachersGet, POST as adminTeachersPost } from "@/app/api/admin/teachers/route";
import { POST as resolveIdentifierPost } from "@/app/api/auth/resolve-identifier/route";
import { POST as verifyTeacherPost } from "@/app/api/admin/verify-teacher/route";
import { GET as adminDocsGet } from "@/app/api/admin/documents/route";
import { POST as adminBookingsPost } from "@/app/api/admin/bookings/route";
import { DELETE as adminSubjectsDelete } from "@/app/api/admin/subjects/route";
import { POST as adminOpsPost } from "@/app/api/admin/operations/route";
import { GET as adminExportGet } from "@/app/api/admin/reports/export/route";

function createAdminDb(seed: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const store: Record<string, Record<string, Record<string, unknown>>> = structuredClone(seed);
  let seq = 0;

  return {
    store,
    collection(name: string) {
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
          if (!store[name][id]) throw new Error(`Missing ${name}/${id}`);
          store[name][id] = { ...store[name][id], ...structuredClone(patch) };
        },
        async delete() {
          delete store[name][id];
        },
      });
      const makeQuery = (filters: Array<{ f: string; v: unknown }> = []) => ({
        where(f: string, _op: string, v: unknown) {
          return makeQuery([...filters, { f, v }]);
        },
        orderBy() {
          return makeQuery(filters);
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
        doc: (id?: string) => makeDocRef(id || `doc_${++seq}`),
        where: (f: string, _op: string, v: unknown) => makeQuery([{ f, v }]),
        orderBy: () => makeQuery(),
        limit: () => makeQuery(),
        get: () => makeQuery().get(),
      };
    },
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
    batch() {
      const ops: Array<() => Promise<void>> = [];
      return {
        set(
          ref: { set: (d: Record<string, unknown>, o?: { merge?: boolean }) => Promise<void> },
          d: Record<string, unknown>,
          o?: { merge?: boolean }
        ) {
          ops.push(() => ref.set(d, o));
        },
        update(ref: { update: (p: Record<string, unknown>) => Promise<void> }, p: Record<string, unknown>) {
          ops.push(() => ref.update(p));
        },
        async commit() {
          await Promise.all(ops.map((fn) => fn()));
        },
      };
    },
  };
}

describe("MENTORA Administrator Control Panel Security & Operations (Firebase)", () => {
  beforeEach(() => {
    mockAdminDb.current = createAdminDb();
    mockSession.current = { configured: true, uid: null, email: null, emailVerified: false, profile: null };
    vi.clearAllMocks();
  });

  it("blocks unauthenticated and non-admin callers across all admin API routes", async () => {
    // 1. Unauthenticated -> 401
    expect((await adminUsersGet(new Request("http://localhost:3000/api/admin/users?userId=u1"))).status).toBe(401);
    expect(
      (
        await adminTeachersPost(
          new Request("http://localhost:3000/api/admin/teachers", {
            method: "POST",
            body: JSON.stringify({ fullName: "Unauth", username: "unauth1", password: "Password123!" }),
          })
        )
      ).status
    ).toBe(401);
    expect((await adminDocsGet(new Request("http://localhost:3000/api/admin/documents?path=t1/doc.pdf"))).status).toBe(401);
    expect((await adminExportGet(new Request("http://localhost:3000/api/admin/reports/export?type=revenue"))).status).toBe(401);

    // 2. Non-admin student -> 403
    mockSession.current = {
      configured: true,
      uid: "stu-1",
      email: "stu@mentora.edu",
      emailVerified: true,
      profile: { id: "stu-1", role: "student", status: "active" },
    };
    expect((await adminUsersPatch(new Request("http://localhost:3000/api/admin/users", { method: "PATCH", body: JSON.stringify({ userId: "stu-2", status: "suspended" }) }))).status).toBe(403);
    expect((await verifyTeacherPost(new Request("http://localhost:3000/api/admin/verify-teacher", { method: "POST", body: JSON.stringify({ teacherId: "t1", decision: "approved" }) }))).status).toBe(403);
    expect((await adminDocsGet(new Request("http://localhost:3000/api/admin/documents?path=t1/doc.pdf"))).status).toBe(403);
    expect((await adminBookingsPost(new Request("http://localhost:3000/api/admin/bookings", { method: "POST", body: JSON.stringify({ action: "admin_cancel", bookingId: "b1" }) }))).status).toBe(403);
    expect((await adminSubjectsDelete(new Request("http://localhost:3000/api/admin/subjects?id=sub1"))).status).toBe(403);
    expect((await adminOpsPost(new Request("http://localhost:3000/api/admin/operations", { method: "POST", body: JSON.stringify({ action: "review_moderate", reviewId: "r1", isHidden: true }) }))).status).toBe(403);
    expect((await adminExportGet(new Request("http://localhost:3000/api/admin/reports/export?type=students"))).status).toBe(403);

    // 3. Suspended admin -> 403
    mockSession.current = {
      configured: true,
      uid: "adm-suspended",
      email: "adm@mentora.edu",
      emailVerified: true,
      profile: { id: "adm-suspended", role: "admin", status: "suspended" },
    };
    expect((await adminExportGet(new Request("http://localhost:3000/api/admin/reports/export?type=audit"))).status).toBe(403);
  });

  it("PATCH /api/admin/users prevents self-suspension and audits valid status changes", async () => {
    const db = createAdminDb({
      profiles: {
        "adm-1": { id: "adm-1", role: "admin", status: "active" },
        "stu-2": { id: "stu-2", role: "student", status: "active" },
      },
    });
    mockAdminDb.current = db;
    mockSession.current = {
      configured: true,
      uid: "adm-1",
      email: "adm@mentora.edu",
      emailVerified: true,
      profile: { id: "adm-1", role: "admin", status: "active" },
    };

    const selfLock = await adminUsersPatch(
      new Request("http://localhost:3000/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ userId: "adm-1", status: "suspended" }),
      })
    );
    expect(selfLock.status).toBe(400);

    const suspendOk = await adminUsersPatch(
      new Request("http://localhost:3000/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify({ userId: "stu-2", status: "suspended", reason: "Policy breach" }),
      })
    );
    expect(suspendOk.status).toBe(200);
    expect(db.store.profiles["stu-2"]?.status).toBe("suspended");
    expect(Object.values(db.store.audit_logs || {}).some((a) => a.action === "user.status.suspended")).toBe(true);
    expect(Object.keys(db.store.notifications || {}).length).toBe(1);
  });

  it("POST /api/admin/verify-teacher records documents_requested history and notes requirement", async () => {
    const db = createAdminDb({
      teacher_profiles: { "t-1": { id: "t-1", verification_status: "pending" } },
      profiles: { "t-1": { id: "t-1", role: "teacher", status: "pending_verification" } },
    });
    mockAdminDb.current = db;
    mockSession.current = {
      configured: true,
      uid: "adm-1",
      email: "adm@mentora.edu",
      emailVerified: true,
      profile: { id: "adm-1", role: "admin", status: "active" },
    };

    const badReq = await verifyTeacherPost(
      new Request("http://localhost:3000/api/admin/verify-teacher", {
        method: "POST",
        body: JSON.stringify({ teacherId: "t-1", decision: "documents_requested", reason: "" }),
      })
    );
    expect(badReq.status).toBe(400);

    const goodReq = await verifyTeacherPost(
      new Request("http://localhost:3000/api/admin/verify-teacher", {
        method: "POST",
        body: JSON.stringify({
          teacherId: "t-1",
          decision: "documents_requested",
          reason: "Please upload stamped university transcript.",
          requestedDocuments: ["Degree Certificate"],
        }),
      })
    );
    expect(goodReq.status).toBe(200);
    const json = await goodReq.json();
    expect(json.verificationStatus).toBe("under_review");
    expect(Object.keys(db.store.teacher_verification_history || {}).length).toBe(1);
    expect(Object.values(db.store.audit_logs || {}).some((a) => a.action === "teacher.verification.documents_requested")).toBe(true);
  });

  it("GET /api/admin/documents enforces path validation and signs teacher credential access", async () => {
    const db = createAdminDb();
    mockAdminDb.current = db;
    mockSession.current = {
      configured: true,
      uid: "adm-1",
      email: "adm@mentora.edu",
      emailVerified: true,
      profile: { id: "adm-1", role: "admin", status: "active" },
    };
    mockSignedUrl.mockResolvedValueOnce("https://signed.local/doc.pdf");

    const traversal = await adminDocsGet(
      new Request("http://localhost:3000/api/admin/documents?path=../../secret.txt")
    );
    expect(traversal.status).toBe(400);

    const valid = await adminDocsGet(
      new Request("http://localhost:3000/api/admin/documents?path=teacher-1/degree.pdf&bucket=teacher-documents")
    );
    expect(valid.status).toBe(200);
    const body = await valid.json();
    expect(body.signedUrl).toBe("https://signed.local/doc.pdf");
    expect(mockSignedUrl).toHaveBeenCalledWith("teacher-documents/teacher-1/degree.pdf", 60);
  });

  it("DELETE /api/admin/subjects protects booked subjects and /api/admin/reports/export returns CSV without PII", async () => {
    const db = createAdminDb({
      bookings: { "b-1": { id: "b-1", subject_id: "sub-1" } },
      profiles: {
        "stu-1": { id: "stu-1", full_name: "Alice Learner", email: "alice@private.edu", status: "active" },
      },
      student_profiles: {
        "stu-1": {
          id: "stu-1",
          grade_level: "Undergraduate",
          course: "CS",
          academic_year: "Junior",
          total_sessions_completed: 5,
          total_learning_minutes: 300,
          streak_days: 4,
        },
      },
    });
    mockAdminDb.current = db;
    mockSession.current = {
      configured: true,
      uid: "adm-1",
      email: "adm@mentora.edu",
      emailVerified: true,
      profile: { id: "adm-1", role: "admin", status: "active" },
    };

    const conflictDel = await adminSubjectsDelete(
      new Request("http://localhost:3000/api/admin/subjects?id=sub-1")
    );
    expect(conflictDel.status).toBe(409);

    const xlsxRes = await adminExportGet(
      new Request("http://localhost:3000/api/admin/reports/export?type=students&format=xlsx")
    );
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get("content-type")).toContain("spreadsheetml.sheet");
    expect(xlsxRes.headers.get("content-disposition")).toContain("mentora-students-");
    expect(xlsxRes.headers.get("content-disposition")).toContain(".xlsx");
    const xlsxBytes = new Uint8Array(await xlsxRes.arrayBuffer());
    expect(xlsxBytes[0]).toBe(0x50); // 'P'
    expect(xlsxBytes[1]).toBe(0x4b); // 'K'
    const xlsxText = new TextDecoder().decode(xlsxBytes);
    expect(xlsxText).toContain("Alice Learner");
    expect(xlsxText).not.toContain("alice@private.edu");

    const pdfRes = await adminExportGet(
      new Request("http://localhost:3000/api/admin/reports/export?type=students&format=pdf")
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("content-type")).toBe("application/pdf");
    expect(pdfRes.headers.get("content-disposition")).toContain(".pdf");
    const pdfText = await pdfRes.text();
    expect(pdfText.startsWith("%PDF-1.4")).toBe(true);
    expect(pdfText).toContain("%%EOF");
    expect(pdfText).toContain("Alice Learner");
    expect(pdfText).not.toContain("alice@private.edu");

    const revPdfRes = await adminExportGet(
      new Request("http://localhost:3000/api/admin/reports/export?type=revenue&format=pdf")
    );
    expect(revPdfRes.status).toBe(200);
    expect(await revPdfRes.text()).toContain("INR");
    expect(Object.values(db.store.audit_logs || {}).some((a) => a.action === "report.exported")).toBe(true);
  });

  it("POST /api/admin/teachers provisions teacher portals (username, email, or both) and resolves username login", async () => {
    const db = createAdminDb({
      subjects: {
        sub_math: { id: "sub_math", name: "Mathematics", is_active: true },
      },
    });
    mockAdminDb.current = db;
    mockSession.current = {
      configured: true,
      uid: "adm-1",
      email: "adm@mentora.edu",
      emailVerified: true,
      profile: { id: "adm-1", role: "admin", status: "active" },
    };

    // 1. Username + password only (synthesizes internal login email)
    const userOnlyRes = await adminTeachersPost(
      new Request("http://localhost:3000/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Dr. Ananya Rao",
          username: "@Ananya.Rao",
          password: "TeacherPass123!",
          qualification: "Ph.D. Mathematics",
          hourlyRate: 45,
          subjects: ["Mathematics"],
        }),
      })
    );
    expect(userOnlyRes.status).toBe(201);
    const userOnlyBody = await userOnlyRes.json();
    expect(userOnlyBody.teacher.username).toBe("ananya.rao");
    expect(userOnlyBody.teacher.email).toBe("ananya.rao@teachers.mentora.local");
    expect(userOnlyBody.teacher.generated_email).toBe(true);
    expect(userOnlyBody.teacher.verification_status).toBe("approved");
    expect(Object.values(db.store.availability || {}).length).toBe(5);
    expect(Object.values(db.store.teacher_subjects || {}).length).toBe(1);

    // 2. Both username and email
    const bothRes = await adminTeachersPost(
      new Request("http://localhost:3000/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Prof. Kiran Verma",
          username: "kiran.verma",
          email: "kiran@university.edu",
          password: "TeacherPass123!",
          autoApprove: false,
        }),
      })
    );
    expect(bothRes.status).toBe(201);
    const bothBody = await bothRes.json();
    expect(bothBody.teacher.username).toBe("kiran.verma");
    expect(bothBody.teacher.email).toBe("kiran@university.edu");
    expect(bothBody.teacher.generated_email).toBe(false);
    expect(bothBody.teacher.verification_status).toBe("pending");

    // 3. Email-only teacher creation
    const emailOnlyRes = await adminTeachersPost(
      new Request("http://localhost:3000/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Maya Patel",
          email: "maya@school.org",
          password: "TeacherPass123!",
        }),
      })
    );
    expect(emailOnlyRes.status).toBe(201);
    const emailOnlyBody = await emailOnlyRes.json();
    expect(emailOnlyBody.teacher.username).toBeNull();
    expect(emailOnlyBody.teacher.email).toBe("maya@school.org");

    // 4. Duplicate username conflict -> 409
    const dupRes = await adminTeachersPost(
      new Request("http://localhost:3000/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Duplicate Teacher",
          username: "ananya.rao",
          password: "TeacherPass123!",
        }),
      })
    );
    expect(dupRes.status).toBe(409);

    // 5. Validation requires username or email -> 400
    const missingCredRes = await adminTeachersPost(
      new Request("http://localhost:3000/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: "No Creds",
          password: "TeacherPass123!",
        }),
      })
    );
    expect(missingCredRes.status).toBe(400);

    // 6. GET /api/admin/teachers returns provisioned directory with usernames
    const listRes = await adminTeachersGet(new Request("http://localhost:3000/api/admin/teachers"));
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.teachers.length).toBe(3);

    // 7. POST /api/auth/resolve-identifier resolves usernames (with/without @) and emails
    const lookupUsername = await resolveIdentifierPost(
      new Request("http://localhost:3000/api/auth/resolve-identifier", {
        method: "POST",
        body: JSON.stringify({ identifier: "@Ananya.Rao" }),
      })
    );
    expect(lookupUsername.status).toBe(200);
    expect(await lookupUsername.json()).toMatchObject({
      ok: true,
      email: "ananya.rao@teachers.mentora.local",
      isUsername: true,
    });

    const lookupEmail = await resolveIdentifierPost(
      new Request("http://localhost:3000/api/auth/resolve-identifier", {
        method: "POST",
        body: JSON.stringify({ identifier: "maya@school.org" }),
      })
    );
    expect(lookupEmail.status).toBe(200);
    expect(await lookupEmail.json()).toMatchObject({
      ok: true,
      email: "maya@school.org",
      isUsername: false,
    });

    const lookupMissing = await resolveIdentifierPost(
      new Request("http://localhost:3000/api/auth/resolve-identifier", {
        method: "POST",
        body: JSON.stringify({ identifier: "unknown_teacher" }),
      })
    );
    expect(lookupMissing.status).toBe(404);

    // 8. Flexible usernames (short letters-only & spaces/symbols without digits/dots/underscores/hyphens)
    const shortRes = await adminTeachersPost(
      new Request("http://localhost:3000/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Vamsi K",
          username: "vk",
          password: "TeacherPass123!",
        }),
      })
    );
    expect(shortRes.status).toBe(201);
    const shortBody = await shortRes.json();
    expect(shortBody.teacher.username).toBe("vk");
    expect(shortBody.teacher.email).toBe("vk@teachers.mentora.local");

    const spacedRes = await adminTeachersPost(
      new Request("http://localhost:3000/api/admin/teachers", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Rahul Sharma",
          username: "Rahul Sharma",
          password: "TeacherPass123!",
        }),
      })
    );
    expect(spacedRes.status).toBe(201);
    const spacedBody = await spacedRes.json();
    expect(spacedBody.teacher.username).toBe("rahul sharma");
    expect(spacedBody.teacher.email).toMatch(/^rahul\.sharma\.[a-f0-9]+@teachers\.mentora\.local$/);

    const lookupSpaced = await resolveIdentifierPost(
      new Request("http://localhost:3000/api/auth/resolve-identifier", {
        method: "POST",
        body: JSON.stringify({ identifier: "Rahul Sharma" }),
      })
    );
    expect(lookupSpaced.status).toBe(200);
    expect(await lookupSpaced.json()).toMatchObject({
      ok: true,
      email: spacedBody.teacher.email,
      isUsername: true,
      username: "rahul sharma",
    });
  });
});
