import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAdminDb, mockApp, mockSession, mockMessaging } = vi.hoisted(() => ({
  mockAdminDb: { current: null as unknown },
  mockApp: { current: { name: "mentora-883e8" } as unknown },
  mockSession: {
    current: {
      configured: true,
      uid: null as string | null,
      email: null as string | null,
      emailVerified: false,
      profile: null as Record<string, unknown> | null,
    },
  },
  mockMessaging: { sendEachForMulticast: vi.fn(async () => ({ successCount: 1 })) },
}));

vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: vi.fn(() => mockAdminDb.current),
  getFirebaseAdminApp: vi.fn(() => mockApp.current),
}));

vi.mock("@/lib/firebase/session", () => ({
  getVerifiedServerSession: vi.fn(async () => mockSession.current),
}));

vi.mock("firebase-admin/messaging", () => ({
  getMessaging: vi.fn(() => mockMessaging),
}));

import { GET as classAccessGet } from "@/app/api/classes/[id]/access/route";
import { POST as pushTokenPost } from "@/app/api/notifications/push-token/route";
import { POST as dispatchNotifPost } from "@/app/api/notifications/dispatch/route";

function createCommsDb(collections: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const store: Record<string, Record<string, Record<string, unknown>>> = structuredClone(collections);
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
      });
      const makeQuery = (filters: Array<{ f: string; v: unknown }> = []) => ({
        where(f: string, _op: string, v: unknown) {
          return makeQuery([...filters, { f, v }]);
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
      };
    },
  };
}

describe("MENTORA Real-Time Class Access & Notification Security", () => {
  beforeEach(() => {
    mockAdminDb.current = createCommsDb();
    mockSession.current = { configured: true, uid: null, email: null, emailVerified: false, profile: null };
    vi.clearAllMocks();
  });

  it("GET /api/classes/[id]/access blocks unauthorized users and cancelled bookings", async () => {
    mockAdminDb.current = createCommsDb({
      classes: {
        c1: {
          id: "c1",
          booking_id: "b1",
          student_id: "stu-1",
          teacher_id: "tch-1",
          room_code: "mentora-abc",
          status: "live",
        },
      },
      bookings: {
        b1: { id: "b1", booking_ref: "MNT-1122", status: "confirmed" },
      },
    });

    // 1. Unauthenticated -> 401
    const unauth = await classAccessGet(new Request("http://localhost:3000/api/classes/c1/access"), {
      params: Promise.resolve({ id: "c1" }),
    });
    expect(unauth.status).toBe(401);

    // 2. Unauthorized intruder -> 403
    mockSession.current = {
      configured: true,
      uid: "intruder-1",
      email: "i@x.com",
      emailVerified: true,
      profile: { id: "intruder-1", role: "student", status: "active", full_name: "Intruder", email: "i@x.com" },
    };
    const forbidden = await classAccessGet(new Request("http://localhost:3000/api/classes/c1/access"), {
      params: Promise.resolve({ id: "c1" }),
    });
    expect(forbidden.status).toBe(403);

    // 3. Authorized student on live class -> 200 signed classroom token
    mockSession.current = {
      configured: true,
      uid: "stu-1",
      email: "alice@mentora.edu",
      emailVerified: true,
      profile: { id: "stu-1", role: "student", status: "active", full_name: "Alice", email: "alice@mentora.edu" },
    };
    const okRes = await classAccessGet(new Request("http://localhost:3000/api/classes/c1/access"), {
      params: Promise.resolve({ id: "c1" }),
    });
    const okJson = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(okJson.roomCode).toBe("mentora-abc");
    expect(okJson.bookingRef).toBe("MNT-1122");
    expect(okJson.participantRole).toBe("student");
    expect(okJson.accessToken).toContain(".");

    // 4. Cancelled booking revokes classroom join -> 409
    (mockAdminDb.current as ReturnType<typeof createCommsDb>).store.bookings.b1.status = "cancelled";
    const revoked = await classAccessGet(new Request("http://localhost:3000/api/classes/c1/access"), {
      params: Promise.resolve({ id: "c1" }),
    });
    expect(revoked.status).toBe(409);
  });

  it("POST /api/notifications/push-token registers Expo & Android FCM tokens cleanly in Firestore", async () => {
    const db = createCommsDb();
    mockAdminDb.current = db;
    mockSession.current = {
      configured: true,
      uid: "stu-1",
      email: "alice@mentora.edu",
      emailVerified: true,
      profile: { id: "stu-1", role: "student" },
    };

    const badRes = await pushTokenPost(
      new Request("http://localhost:3000/api/notifications/push-token", {
        method: "POST",
        body: JSON.stringify({ platform: "expo", token: "" }),
      })
    );
    expect(badRes.status).toBe(400);

    const okRes = await pushTokenPost(
      new Request("http://localhost:3000/api/notifications/push-token", {
        method: "POST",
        body: JSON.stringify({
          platform: "expo",
          token: "ExponentPushToken[abc123]",
          deviceName: "Pixel 8",
        }),
      })
    );
    expect(okRes.status).toBe(200);
    expect(Object.keys(db.store.push_tokens).length).toBe(1);
  });

  it("POST /api/notifications/dispatch enforces conversation_participants authorization & dispatches FCM", async () => {
    const db = createCommsDb({
      conversations: {
        "conv_stu-1_tch-1": { id: "conv_stu-1_tch-1", student_id: "stu-1", teacher_id: "tch-1" },
      },
      conversation_participants: {
        "conv_stu-1_tch-1_stu-1": { conversation_id: "conv_stu-1_tch-1", user_id: "stu-1" },
      },
      push_tokens: {
        "tch-1_tok": { user_id: "tch-1", platform: "android", token: "fcm_token_valid_1", is_active: true },
      },
    });
    mockAdminDb.current = db;
    mockSession.current = {
      configured: true,
      uid: "stu-1",
      email: "alice@mentora.edu",
      emailVerified: true,
      profile: { id: "stu-1", role: "student" },
    };

    // Unrelated stranger target -> 403
    const spoofingRes = await dispatchNotifPost(
      new Request("http://localhost:3000/api/notifications/dispatch", {
        method: "POST",
        body: JSON.stringify({ recipientUserId: "stranger-99", title: "Hi", body: "Blocked" }),
      })
    );
    expect(spoofingRes.status).toBe(403);

    // Connected teacher peer -> 200 + FCM dispatch
    const validRes = await dispatchNotifPost(
      new Request("http://localhost:3000/api/notifications/dispatch", {
        method: "POST",
        body: JSON.stringify({ recipientUserId: "tch-1", title: "Message", body: "Ready for calculus!" }),
      })
    );
    expect(validRes.status).toBe(200);
    const json = await validRes.json();
    expect(json.fcmDispatched).toBe(1);
    expect(Object.keys(db.store.notifications).length).toBe(1);
  });
});
