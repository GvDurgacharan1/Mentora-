import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import {
  cancelBookingAtomic,
  completeBookingPaymentAtomic,
  createBookingAtomic,
  createTeacherPayoutAtomic,
  DomainTransactionError,
  processRefundAtomic,
  rescheduleBookingAtomic,
  submitReviewAtomic,
} from "@/lib/firebase/transactions";

/**
 * Serializable in-memory Firestore harness with per-transaction mutex queue
 * to faithfully test concurrent double-booking race conditions and ledger ACID behavior.
 */
function createSerializableFirestore(seed: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const store: Record<string, Record<string, Record<string, unknown>>> = structuredClone(seed);
  let seq = 0;
  let txChain = Promise.resolve();

  const makeDocRef = (col: string, id: string) => ({
    id,
    path: `${col}/${id}`,
    async get() {
      const d = store[col]?.[id];
      return { exists: Boolean(d), id, data: () => (d ? structuredClone(d) : undefined), ref: makeDocRef(col, id) };
    },
    async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
      store[col] = store[col] || {};
      store[col][id] = opts?.merge ? { ...(store[col][id] || {}), ...structuredClone(data) } : structuredClone(data);
    },
    async update(patch: Record<string, unknown>) {
      if (!store[col]?.[id]) throw new Error(`Missing document ${col}/${id}`);
      store[col][id] = { ...store[col][id], ...structuredClone(patch) };
    },
    async delete() {
      if (store[col]) delete store[col][id];
    },
  });

  const db = {
    store,
    collection(name: string) {
      store[name] = store[name] || {};
      const makeQuery = (filters: Array<{ f: string; op: string; v: unknown }> = []) => ({
        where(f: string, op: string, v: unknown) {
          return makeQuery([...filters, { f, op, v }]);
        },
        orderBy() {
          return makeQuery(filters);
        },
        limit(n: number) {
          return {
            ...makeQuery(filters),
            async get() {
              const all = await makeQuery(filters).get();
              return { empty: all.docs.slice(0, n).length === 0, size: Math.min(n, all.docs.length), docs: all.docs.slice(0, n) };
            },
          };
        },
        async get() {
          const docs = Object.entries(store[name] || {})
            .filter(([, d]) =>
              filters.every(({ f, op, v }) => {
                if (op === "==") return d[f] === v;
                if (op === "in" && Array.isArray(v)) return v.includes(d[f]);
                return true;
              })
            )
            .map(([id, d]) => ({ id, data: () => structuredClone(d), ref: makeDocRef(name, id) }));
          return { empty: docs.length === 0, size: docs.length, docs };
        },
      });

      return {
        doc: (id?: string) => makeDocRef(name, id || `id_${++seq}`),
        where: (f: string, op: string, v: unknown) => makeQuery([{ f, op, v }]),
        get: () => makeQuery().get(),
      };
    },
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const next = txChain.then(async () => {
        const staging = structuredClone(store);
        const stageRef = (ref: { path: string; id: string }) => {
          const [col, id] = ref.path.split("/");
          return { col, id };
        };
        const tx = {
          async get(target: { path?: string; id?: string; get?: () => Promise<unknown> }) {
            if (target.path) {
              const [col, id] = target.path.split("/");
              const d = staging[col]?.[id];
              return { exists: Boolean(d), id: id!, data: () => (d ? structuredClone(d) : undefined), ref: target };
            }
            return target.get?.();
          },
          set(ref: { path: string; id: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) {
            const { col, id } = stageRef(ref);
            staging[col] = staging[col] || {};
            staging[col][id] = opts?.merge
              ? { ...(staging[col][id] || {}), ...structuredClone(data) }
              : structuredClone(data);
          },
          update(ref: { path: string; id: string }, patch: Record<string, unknown>) {
            const { col, id } = stageRef(ref);
            if (!staging[col]?.[id]) throw new Error(`Missing document ${col}/${id}`);
            staging[col][id] = { ...staging[col][id], ...structuredClone(patch) };
          },
          delete(ref: { path: string; id: string }) {
            const { col, id } = stageRef(ref);
            if (staging[col]) delete staging[col][id];
          },
        };
        const res = await fn(tx);
        // Commit staged mutations atomically upon success
        Object.keys(store).forEach((k) => delete store[k]);
        Object.assign(store, staging);
        return res;
      });
      txChain = next.then(
        () => undefined,
        () => undefined
      );
      return next;
    },
  };

  return db;
}

describe("MENTORA Firebase Complete Audit: 25 Entities, Security Rules, Race Conditions & Secret Hygiene", () => {
  it("defines and secures all 25 canonical database entities in COLLECTIONS & firestore.rules", () => {
    const required25 = [
      "profiles",
      "student_profiles",
      "teacher_profiles",
      "teacher_qualifications",
      "subjects",
      "teacher_subjects",
      "availability",
      "bookings",
      "payments",
      "refunds",
      "payouts",
      "conversations",
      "conversation_participants",
      "messages",
      "classes",
      "attendance",
      "learning_materials",
      "assignments",
      "assignment_submissions",
      "reviews",
      "favorites",
      "notifications",
      "complaints",
      "subscriptions",
      "audit_logs",
    ];

    const collectionValues = new Set<string>(Object.values(COLLECTIONS));
    const rulesPath = path.resolve(process.cwd(), "..", "firestore.rules");
    const rulesText = fs.readFileSync(rulesPath, "utf8");

    for (const entity of required25) {
      expect(collectionValues.has(entity), `Missing ${entity} in COLLECTIONS`).toBe(true);
      expect(rulesText, `Missing rule match for /${entity} in firestore.rules`).toContain(`match /${entity}/`);
    }

    // Ensure private storage buckets exist in storage.rules & financial/audit tables lock direct client writes
    const storagePath = path.resolve(process.cwd(), "..", "storage.rules");
    const storageText = fs.readFileSync(storagePath, "utf8");
    for (const prefix of Object.values(STORAGE_BUCKETS)) {
      expect(storageText).toContain(`match /${prefix}/`);
    }
    expect(rulesText).toMatch(/match \/payments\/[\s\S]*allow write: if false;/);
    expect(rulesText).toMatch(/match \/audit_logs\/[\s\S]*allow write: if false;/);
    expect(rulesText).toMatch(/match \/transaction_logs\/[\s\S]*allow write: if false;/);
    expect(rulesText).toMatch(/match \/booking_locks\/[\s\S]*allow write: if false;/);
  });

  it("prevents concurrent double-booking race conditions via Firestore booking_locks transactions", async () => {
    const futureDate = new Date(Date.now() + 72 * 3600_000).toISOString().slice(0, 10);
    const startAt = `${futureDate}T14:00:00.000Z`;
    const endAt = `${futureDate}T15:00:00.000Z`;

    const db = createSerializableFirestore({
      teacher_profiles: {
        "tch-1": {
          id: "tch-1",
          hourly_rate: 60,
          commission_rate: 15,
          verification_status: "approved",
          total_sessions: 0,
        },
      },
      subjects: { "sub-1": { id: "sub-1", name: "Calculus", is_active: true } },
      teacher_subjects: {
        ts1: { id: "ts1", teacher_id: "tch-1", subject_id: "sub-1", hourly_rate: 60, is_active: true },
      },
      availability: {},
    });

    // Two students attempt to book the exact same teacher & overlapping time concurrently
    const [r1, r2] = await Promise.allSettled([
      createBookingAtomic(db as never, {
        studentId: "stu-A",
        teacherId: "tch-1",
        subjectId: "sub-1",
        startAt,
        endAt,
      }),
      createBookingAtomic(db as never, {
        studentId: "stu-B",
        teacherId: "tch-1",
        subjectId: "sub-1",
        startAt: `${futureDate}T14:30:00.000Z`,
        endAt: `${futureDate}T15:30:00.000Z`,
      }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(DomainTransactionError);

    // Adjacent non-overlapping slot 15:00-16:00 MUST succeed cleanly
    const adjacent = await createBookingAtomic(db as never, {
      studentId: "stu-B",
      teacherId: "tch-1",
      subjectId: "sub-1",
      startAt: `${futureDate}T15:00:00.000Z`,
      endAt: `${futureDate}T16:00:00.000Z`,
    });
    expect(adjacent.booking_ref).toMatch(/^MNT-/);

    // Unverified teacher cannot be booked -> 403
    db.store.teacher_profiles["tch-pending"] = { id: "tch-pending", hourly_rate: 40, verification_status: "pending" };
    await expect(
      createBookingAtomic(db as never, {
        studentId: "stu-A",
        teacherId: "tch-pending",
        subjectId: "sub-1",
        startAt,
        endAt,
      })
    ).rejects.toThrow("Only verified approved teachers can accept bookings");
  });

  it("handles atomic payment idempotency, reschedule slot lock swapping, tiered refunds, payouts & reviews", async () => {
    const futureDate = new Date(Date.now() + 96 * 3600_000).toISOString().slice(0, 10);
    const db = createSerializableFirestore({
      teacher_profiles: {
        "tch-1": { id: "tch-1", hourly_rate: 100, commission_rate: 15, verification_status: "approved", total_sessions: 0 },
      },
      student_profiles: { "stu-1": { id: "stu-1", total_sessions_completed: 0 } },
      subjects: { "sub-1": { id: "sub-1", name: "Physics", is_active: true } },
    });

    const booking = await createBookingAtomic(db as never, {
      studentId: "stu-1",
      teacherId: "tch-1",
      subjectId: "sub-1",
      startAt: `${futureDate}T10:00:00.000Z`,
      endAt: `${futureDate}T11:00:00.000Z`,
    });

    // Idempotent payment settlement
    const p1 = await completeBookingPaymentAtomic(db as never, {
      bookingId: booking.id,
      provider: "razorpay",
      providerPaymentId: "pay_live_1",
      paymentMethod: "upi",
      idempotencyKey: "idk_1",
      verifiedVia: "razorpay_signature",
    });
    const p2 = await completeBookingPaymentAtomic(db as never, {
      bookingId: booking.id,
      provider: "razorpay",
      providerPaymentId: "pay_live_1",
      paymentMethod: "upi",
      idempotencyKey: "idk_1",
      verifiedVia: "razorpay_signature",
    });
    expect(p1.status).toBe("paid");
    expect(p2.receipt_number).toBe(p1.receipt_number);
    expect(Object.keys(db.store.transaction_logs)).toHaveLength(1);

    // Reschedule releases old lock 10:00 and acquires 12:00 lock
    const rescheduled = await rescheduleBookingAtomic(db as never, {
      bookingId: booking.id,
      actorId: "stu-1",
      actorRole: "student",
      newStartAt: `${futureDate}T12:00:00.000Z`,
      newEndAt: `${futureDate}T13:00:00.000Z`,
    });
    expect(rescheduled.status).toBe("rescheduled");
    const lockSlots = (db.store.booking_locks[`tch-1_${futureDate}`]?.active_slots as Array<{ start_at: string }>) || [];
    expect(lockSlots.some((s) => s.start_at === `${futureDate}T10:00:00.000Z`)).toBe(false);
    expect(lockSlots.some((s) => s.start_at === `${futureDate}T12:00:00.000Z`)).toBe(true);

    // Teacher payout disburses available net earnings ($85 on $100 with 15% commission)
    const payout = await createTeacherPayoutAtomic(db as never, {
      teacherId: "tch-1",
      adminId: "adm-1",
    });
    expect(payout.amount).toBe(85);

    // Cancel >= 24h in advance issues full $100 pending refund & releases lock
    const cancelled = await cancelBookingAtomic(db as never, {
      bookingId: booking.id,
      actorId: "stu-1",
      actorRole: "student",
      reason: "Schedule conflict",
    });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.refund_amount).toBe(100);
    const refundDoc = Object.values(db.store.refunds)[0];
    expect(refundDoc.status).toBe("pending");
    await processRefundAtomic(db as never, { refundId: String(refundDoc.id), adminId: "adm-1", status: "approved" });
    expect((db.store.refunds[String(refundDoc.id)] as { status: string }).status).toBe("approved");

    // Review guard: cannot review cancelled booking, only completed
    await expect(
      submitReviewAtomic(db as never, { bookingId: booking.id, studentId: "stu-1", rating: 5, comment: "Great!" })
    ).rejects.toThrow("Only completed sessions");
  });

  it("ensures private backend secrets and Supabase references never appear in client/mobile source code", () => {
    const repoRoot = path.resolve(process.cwd(), "..");
    const forbiddenClientSecrets = [
      "FIREBASE_PRIVATE_KEY",
      "FIREBASE_CLIENT_EMAIL",
      "RAZORPAY_KEY_SECRET",
      "RAZORPAY_WEBHOOK_SECRET",
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "GEMINI_API_KEY",
      "OPENAI_API_KEY",
    ];

    const collectFiles = (dir: string, exts: string[]): string[] => {
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
        if (["node_modules", ".next", "build", ".expo"].includes(ent.name)) return [];
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) return collectFiles(full, exts);
        return exts.some((e) => ent.name.endsWith(e)) ? [full] : [];
      });
    };

    const clientFiles = [
      ...collectFiles(path.join(repoRoot, "web", "src", "components"), [".ts", ".tsx"]),
      ...collectFiles(path.join(repoRoot, "mobile", "src"), [".ts", ".tsx"]),
      ...collectFiles(path.join(repoRoot, "android", "app", "src"), [".kt", ".kts"]),
    ];

    for (const file of clientFiles) {
      const content = fs.readFileSync(file, "utf8");
      for (const secretKey of forbiddenClientSecrets) {
        expect(content, `${secretKey} leaked into client file ${file}`).not.toContain(secretKey);
      }
      expect(content.toLowerCase(), `Stray supabase reference in ${file}`).not.toContain("@supabase");
    }

    expect(fs.existsSync(path.join(repoRoot, "supabase"))).toBe(false);
  });
});
