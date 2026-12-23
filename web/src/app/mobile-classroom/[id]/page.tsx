import { MobileJitsiRoom } from "@/components/workspace/MobileJitsiRoom";
import { getAdminDb } from "@/lib/firebase/admin";
import { getFirebaseConfig } from "@/lib/env";
import { verifyClassroomAccessToken } from "@/lib/firebase/classroomAccess";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mentora Classroom", referrer: "no-referrer" as const };

export default async function MobileClassroomPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ uid?: string; token?: string }>;
}) {
  const [{ id }, search] = await Promise.all([props.params, props.searchParams]);
  const db = getAdminDb();
  const verified = db && search.uid && search.token
    ? await verifyClassroomAccessToken(db, id, search.uid, search.token)
    : null;
  if (!verified) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 p-6 text-white">
        <section className="max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 text-center">
          <h1 className="text-lg font-bold">Classroom link expired</h1>
          <p className="mt-2 text-sm text-slate-300">Return to the Mentora app and open the class again.</p>
        </section>
      </main>
    );
  }

  const cfg = getFirebaseConfig();
  return (
    <MobileJitsiRoom
      classId={id}
      userId={verified.uid}
      userName={verified.displayName}
      role={verified.role}
      roomCode={verified.class.room_code}
      jitsiDomain={cfg.jitsiDomain}
      accessToken={search.token!}
      initialClassStatus={verified.class.status}
      title={verified.class.title || "Mentora Group Class"}
    />
  );
}
