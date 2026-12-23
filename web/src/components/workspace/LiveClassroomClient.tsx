"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Play,
  Radio,
  Send,
  Upload,
  Users,
  Video,
  VideoOff,
  Wifi,
} from "lucide-react";
import { collection, doc, onSnapshot, query, setDoc, where } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { getFirebaseDb, getFirebaseStorage } from "@/lib/firebase/client";
import { COLLECTIONS, STORAGE_BUCKETS } from "@/lib/firebase/collections";
import { StatusBadge } from "@/components/StatusBadge";
import type { AttendanceRecord, LearningMaterial, OnlineClass, UserRole } from "@/types/database";

interface JitsiExternalApiInstance {
  executeCommand: (command: string, ...args: unknown[]) => void;
  addListener: (event: string, listener: (payload: Record<string, unknown>) => void) => void;
  getIFrame?: () => HTMLIFrameElement;
  getParticipantsInfo?: () => Array<{ participantId?: string; displayName?: string }>;
  dispose: () => void;
}

function delegateMediaPermissions(api: JitsiExternalApiInstance, domain: string) {
  const iframe = api.getIFrame?.();
  if (!iframe) return;
  let jitsiOrigin = "https://meet.jit.si";
  try {
    jitsiOrigin = new URL(domain.startsWith("http") ? domain : `https://${domain}`).origin;
  } catch {
    // Keep the public Jitsi origin as the safe fallback for malformed config.
  }
  const current = iframe.getAttribute("allow") || "";
  const permissions = current
    .split(";")
    .map((permission) => permission.trim())
    .filter((permission) => permission && !/^(camera|microphone|display-capture)\b/i.test(permission));
  ["camera", "microphone", "display-capture"].forEach((permission) => {
    permissions.push(`${permission} ${jitsiOrigin}`);
  });
  ["autoplay", "fullscreen"].forEach((permission) => {
    if (!permissions.includes(permission)) permissions.push(permission);
  });
  iframe.setAttribute("allow", permissions.join("; "));
  iframe.allowFullscreen = true;
}

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (
      domain: string,
      options: Record<string, unknown>
    ) => JitsiExternalApiInstance;
  }
}

interface RoomChatMessage {
  id: string;
  senderName: string;
  role: string;
  text: string;
  sentAt: string;
}

interface ParticipantPresence {
  id: string;
  name: string;
  role: string;
}

function formatTimer(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, "0")).join(":");
}

export function LiveClassroomClient({
  cls: initialCls,
  role,
  userId,
  userName,
  initialMaterials = [],
  initialAttendance = null,
}: {
  cls: OnlineClass;
  role: UserRole;
  userId: string;
  userName: string;
  initialMaterials?: LearningMaterial[];
  initialAttendance?: AttendanceRecord | null;
}) {
  const router = useRouter();
  const [cls, setCls] = useState<OnlineClass>(initialCls);
  const [materials, setMaterials] = useState<LearningMaterial[]>(initialMaterials);
  const [attendanceRecord, setAttendanceRecord] = useState<AttendanceRecord | null>(initialAttendance);

  const [accessState, setAccessState] = useState<{
    verified: boolean;
    roomCode: string;
    jitsiDomain: string;
    meetingUrl: string;
    bookingRef: string;
    waitingForTeacher: boolean;
    error?: string;
  }>({
    verified: false,
    roomCode: initialCls.room_code,
    jitsiDomain: "meet.jit.si",
    meetingUrl: initialCls.meeting_url,
    bookingRef: initialCls.bookings?.booking_ref || "",
    waitingForTeacher: role === "student" && initialCls.status === "scheduled",
  });

  const [joined, setJoined] = useState(false);
  const [connStatus, setConnStatus] = useState<"Ready to join" | "Connecting..." | "Connected (Live HD)" | "Left session" | "Video room could not load. Refresh and try again.">(
    "Ready to join"
  );
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [participants, setParticipants] = useState<ParticipantPresence[]>([]);
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [firestoreSyncFailed, setFirestoreSyncFailed] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [sideTab, setSideTab] = useState<"chat" | "materials" | "manage">("chat");

  const [summary, setSummary] = useState(initialCls.session_summary || "");
  const [attendance, setAttendance] = useState<string>(initialAttendance?.status || "present");
  const [matTitle, setMatTitle] = useState("");
  const [matFile, setMatFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const jitsiContainerRef = useRef<HTMLDivElement>(null);
  const jitsiApiRef = useRef<JitsiExternalApiInstance | null>(null);
  const hostStartRequestedRef = useRef(false);
  const hostStartCalledRef = useRef(false);

  // Verify access and poll while a student waits for the teacher to enter.
  useEffect(() => {
    let active = true;
    const refreshAccess = async () => {
      try {
        const response = await fetch(`/api/classes/${cls.id}/access`, { cache: "no-store" });
        const data = await response.json();
        if (!active) return;
        if (response.ok && data.ok) {
          if (["scheduled", "live", "ended", "cancelled"].includes(String(data.classStatus))) {
            setCls((prev) => ({
              ...prev,
              status: data.classStatus as OnlineClass["status"],
              actual_start: typeof data.actualStart === "string" ? data.actualStart : prev.actual_start,
            }));
          }
          if (Array.isArray(data.activeParticipants)) {
            setParticipants(data.activeParticipants as ParticipantPresence[]);
          }
          if (Array.isArray(data.roomChat)) setChatMessages(data.roomChat as RoomChatMessage[]);
          setAccessState({
            verified: true,
            roomCode: data.roomCode,
            jitsiDomain: data.jitsiDomain || "meet.jit.si",
            meetingUrl: data.meetingUrl,
            bookingRef: data.bookingRef || "",
            waitingForTeacher: Boolean(data.waitingForTeacher),
          });
        } else {
          setAccessState((prev) => ({
            ...prev,
            verified: false,
            waitingForTeacher: false,
            error: data.error || "Unauthorized access to classroom",
          }));
        }
      } catch {
        if (active) setAccessState((prev) => ({ ...prev, verified: false, error: "Could not verify classroom access. Retry in a moment." }));
      }
    };
    void refreshAccess();
    const poll = setInterval(() => {
      if (
        !accessState.verified ||
        firestoreSyncFailed ||
        (role === "student" && cls.status === "scheduled")
      ) void refreshAccess();
    }, 4000);

    return () => {
      active = false;
      clearInterval(poll);
    };
  }, [accessState.verified, cls.id, cls.status, firestoreSyncFailed, role]);

  // Live Firestore Sync for Class Status, In-Class Chat Messages, Presence & Learning Materials
  useEffect(() => {
    const db = getFirebaseDb();
    if (!db) return;

    const classRef = doc(db, COLLECTIONS.CLASSES, cls.id);
    const unsubClass = onSnapshot(classRef, (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as OnlineClass & {
        room_chat?: RoomChatMessage[];
        active_participants?: ParticipantPresence[];
      };
      setCls((prev) => ({ ...prev, ...data }));
      if (Array.isArray(data.room_chat)) setChatMessages(data.room_chat);
      if (Array.isArray(data.active_participants)) setParticipants(data.active_participants);
    }, () => {
      setFirestoreSyncFailed(true);
      setStatusMsg("Live updates are reconnecting. Video and class access will keep syncing securely.");
    });

    const matsQ = query(
      collection(db, COLLECTIONS.LEARNING_MATERIALS),
      where("teacher_id", "==", cls.teacher_id)
    );
    const unsubMats = onSnapshot(matsQ, (snapshot) => {
      const list = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }) as LearningMaterial)
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
      setMaterials(list);
    }, () => {
      setFirestoreSyncFailed(true);
      setStatusMsg("Live updates are reconnecting. Existing class materials remain available.");
    });

    return () => {
      unsubClass();
      unsubMats();
    };
  }, [cls.id, cls.teacher_id, role, userId, userName]);

  // Session elapsed timer
  useEffect(() => {
    if (!joined && cls.status !== "live") return;
    const baseMs = cls.actual_start ? Date.parse(cls.actual_start) : Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)));
    }, 1000);
    return () => clearInterval(timer);
  }, [cls.actual_start, cls.status, joined]);

  const disposeJitsi = useCallback(() => {
    if (jitsiApiRef.current) {
      try {
        jitsiApiRef.current.executeCommand("hangup");
        jitsiApiRef.current.dispose();
      } catch {
        // Ignore teardown issues
      }
      jitsiApiRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => disposeJitsi();
  }, [disposeJitsi]);

  const syncPresence = useCallback(async (joined: boolean) => {
    await fetch(`/api/classes/${cls.id}/presence`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ joined }),
    }).catch(() => {});
  }, [cls.id]);

  const activateAfterTeacherJoins = useCallback(async () => {
    if (hostStartCalledRef.current) return;
    hostStartCalledRef.current = true;
    setLoading(true);
    try {
      const response = await fetch(`/api/classes/${cls.id}/start`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) {
        hostStartCalledRef.current = false;
        hostStartRequestedRef.current = false;
        setStatusMsg(data.error || "Could not start live class");
      } else if (data.class) {
        setCls((prev) => ({ ...prev, ...data.class }));
        setStatusMsg(`Live class started. ${data.studentsNotified || 0} student${data.studentsNotified === 1 ? " was" : "s were"} notified.`);
        router.refresh();
      }
    } catch {
      hostStartCalledRef.current = false;
      setStatusMsg("Could not start live class. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, [cls.id, router]);

  const joinClass = () => {
    if (!accessState.verified || (role === "student" && cls.status !== "live")) return;
    setJoined(true);
    setConnStatus("Connecting...");

    const mountApi = () => {
      if (!window.JitsiMeetExternalAPI || !jitsiContainerRef.current) {
        setJoined(false);
        setConnStatus("Video room could not load. Refresh and try again.");
        return;
      }
      disposeJitsi();
      const api = new window.JitsiMeetExternalAPI(accessState.jitsiDomain, {
        roomName: accessState.roomCode,
        parentNode: jitsiContainerRef.current,
        width: "100%",
        height: 500,
        userInfo: { displayName: role === "teacher" || role === "admin" ? `MENTORA_TEACHER: ${userName}` : userName },
        configOverwrite: {
          prejoinPageEnabled: false,
          startWithAudioMuted: false,
          startWithVideoMuted: false,
          toolbarButtons: role === "teacher" || role === "admin"
            ? ["microphone", "camera", "desktop", "participants-pane", "tileview", "settings", "security", "chat", "raisehand", "hangup"]
            : ["microphone", "camera", "chat", "raisehand", "hangup"],
          disableSelfView: role === "student",
        },
        interfaceConfigOverwrite: {
          SHOW_JITSI_WATERMARK: false,
          DISABLE_JOIN_LEAVE_NOTIFICATIONS: false,
        },
      });
      delegateMediaPermissions(api, accessState.jitsiDomain);

      api.addListener("videoConferenceJoined", () => {
        setConnStatus("Connected (Live HD)");
        void syncPresence(true);
        if (role === "teacher" || role === "admin") {
          api.executeCommand("setTileView", true);
          if (hostStartRequestedRef.current) void activateAfterTeacherJoins();
        } else {
          api.executeCommand("setTileView", false);
          api.executeCommand("toggleFilmStrip");
          const teacher = api.getParticipantsInfo?.().find((participant) => participant.displayName?.startsWith("MENTORA_TEACHER:"));
          if (teacher?.participantId) api.executeCommand("setLargeVideoParticipant", teacher.participantId);
        }
      });
      api.addListener("participantJoined", (participant) => {
        if (role === "student" && String(participant.displayName || "").startsWith("MENTORA_TEACHER:") && participant.id) {
          api.executeCommand("setLargeVideoParticipant", participant.id);
        }
      });
      api.addListener("videoConferenceLeft", () => {
        void syncPresence(false);
        setConnStatus("Left session");
        setJoined(false);
      });
      api.addListener("audioMuteStatusChanged", (ev) => setMicMuted(Boolean(ev.muted)));
      api.addListener("videoMuteStatusChanged", (ev) => setCamOff(Boolean(ev.muted)));
      api.addListener("screenSharingStatusChanged", (ev) => setSharingScreen(Boolean(ev.on)));

      jitsiApiRef.current = api;
    };

    if (window.JitsiMeetExternalAPI) {
      mountApi();
      return;
    }

    const script = document.createElement("script");
    script.src = `https://${accessState.jitsiDomain}/external_api.js`;
    script.async = true;
    script.onload = mountApi;
    script.onerror = () => {
      setJoined(false);
      setConnStatus("Video room could not load. Refresh and try again.");
    };
    document.body.appendChild(script);
  };

  const leaveClass = useCallback(() => {
    void syncPresence(false);
    disposeJitsi();
    setJoined(false);
    setConnStatus("Left session");
  }, [disposeJitsi, syncPresence]);

  useEffect(() => {
    if (joined && (accessState.error || cls.status === "ended" || cls.status === "cancelled")) {
      leaveClass();
    }
  }, [accessState.error, cls.status, joined, leaveClass]);

  const toggleAudio = () => {
    if (jitsiApiRef.current) jitsiApiRef.current.executeCommand("toggleAudio");
    else setMicMuted((m) => !m);
  };

  const toggleVideo = () => {
    if (jitsiApiRef.current) jitsiApiRef.current.executeCommand("toggleVideo");
    else setCamOff((c) => !c);
  };

  const toggleShareScreen = () => {
    if (jitsiApiRef.current) jitsiApiRef.current.executeCommand("toggleShareScreen");
    else setSharingScreen((s) => !s);
  };

  const sendRoomChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatDraft.trim()) return;
    const text = chatDraft.trim();
    setLoading(true);
    try {
      const response = await fetch(`/api/classes/${cls.id}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Message could not be sent.");
      setChatMessages((prev) => [...prev.filter((message) => message.id !== data.message.id), data.message]);
      setChatDraft("");
    } catch (error) {
      setStatusMsg(error instanceof Error ? error.message : "Message could not be sent.");
    } finally {
      setLoading(false);
    }
  };

  const startLiveClass = async () => {
    hostStartRequestedRef.current = true;
    hostStartCalledRef.current = false;
    if (joined && jitsiApiRef.current) await activateAfterTeacherJoins();
    else {
      setStatusMsg("Connecting to your room. Students can join after you are inside.");
      joinClass();
    }
  };

  const completeSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`/api/classes/${cls.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionSummary: summary, attendanceStatus: attendance }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusMsg(json.error || "Could not end class");
      } else {
        setCls((prev) => ({ ...prev, status: "ended", session_summary: summary }));
        setAttendanceRecord((prev) =>
          prev ? { ...prev, status: attendance as AttendanceRecord["status"] } : null
        );
        setStatusMsg("Session ended, attendance marked, and summary saved for student!");
        router.refresh();
      }
    } catch {
      setStatusMsg("Could not reach the class service. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const uploadResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matFile) return;
    const db = getFirebaseDb();
    const storage = getFirebaseStorage();
    if (!db || !storage) return;

    setLoading(true);
    try {
      const path = `${STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX}/${cls.teacher_id}/${Date.now()}_${matFile.name.replace(/\s+/g, "_")}`;
      await uploadBytes(ref(storage, path), matFile, {
        contentType: matFile.type || "application/octet-stream",
      });
      const matId = `mat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const matDoc: LearningMaterial = {
        id: matId,
        teacher_id: cls.teacher_id,
        subject_id: cls.subject_id,
        booking_id: cls.booking_id,
        title: matTitle.trim() || matFile.name,
        description: `Shared in ${cls.title}`,
        file_path: path,
        file_name: matFile.name,
        file_type: matFile.type || "application/pdf",
        file_size_bytes: matFile.size,
        visibility: "enrolled_students",
        download_count: 0,
        created_at: new Date().toISOString(),
      };
      await setDoc(doc(db, COLLECTIONS.LEARNING_MATERIALS, matId), matDoc);
      setMaterials((prev) => [matDoc, ...prev]);
      setMatTitle("");
      setMatFile(null);
      setStatusMsg("Class resource uploaded!");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setLoading(false);
    }
  };

  const downloadMaterial = async (path: string) => {
    if (path.startsWith("http://") || path.startsWith("https://")) {
      window.open(path, "_blank", "noopener,noreferrer");
      return;
    }
    const storage = getFirebaseStorage();
    if (!storage) return;
    const normPath = path.startsWith(`${STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX}/`)
      ? path
      : `${STORAGE_BUCKETS.LEARNING_MATERIALS_PREFIX}/${path}`;
    const url = await getDownloadURL(ref(storage, normPath));
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (accessState.error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
        {accessState.error}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Bar: Title, Room Code, Connection Status, Timer, Teacher Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Video className="h-5 w-5 text-blue-600" />
            <h1 className="text-xl font-extrabold">{cls.title}</h1>
            <StatusBadge status={cls.status} />
            {accessState.bookingRef && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold dark:bg-slate-800">
                {accessState.bookingRef}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span>
              Room: <code className="font-mono font-semibold">{accessState.roomCode}</code>
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-cyan-400">
              <Wifi className="h-3.5 w-3.5" /> {connStatus}
            </span>
            <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-700 dark:text-slate-200">
              <Clock className="h-3.5 w-3.5 text-purple-600" /> {formatTimer(elapsedSec)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-emerald-600" /> {participants.length} active
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(role === "teacher" || role === "admin") && cls.status === "scheduled" && (
            <button
              type="button"
              disabled={loading}
              onClick={startLiveClass}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Radio className="h-3.5 w-3.5" /> Start Class &amp; Notify
            </button>
          )}
          {!joined && cls.status !== "ended" && (
            <button
              type="button"
              disabled={!accessState.verified || (role === "student" && cls.status !== "live")}
              onClick={joinClass}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-700 to-purple-600 px-4 py-2 text-xs font-bold text-white hover:opacity-95"
            >
              <Play className="h-3.5 w-3.5" /> Join Video Room
            </button>
          )}
          {joined && (
            <button
              type="button"
              onClick={leaveClass}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
            >
              <PhoneOff className="h-3.5 w-3.5" /> Leave Class
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
          /unavailable|reconnect|could not|error/i.test(statusMsg)
            ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
            : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
        }`}>
          { /unavailable|reconnect|could not|error/i.test(statusMsg)
            ? <Wifi className="h-4 w-4" />
            : <CheckCircle2 className="h-4 w-4" />}
          {statusMsg}
        </div>
      )}

      {/* Main Split: Genuine Jitsi Video Canvas + Controls vs Realtime Chat / Resources / Session Controls */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          <div className="relative overflow-hidden rounded-3xl border border-blue-100 bg-slate-950 shadow-md dark:border-slate-800">
            <div ref={jitsiContainerRef} className={joined ? "h-[500px] w-full" : "hidden"} />
            {!joined && (
              <div className="flex h-[500px] flex-col items-center justify-center gap-4 p-8 text-center text-white">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600/30 text-cyan-300">
                  <Video className="h-8 w-8" />
                </div>
                <div className="max-w-md space-y-1">
                  <h2 className="text-lg font-extrabold">
                    {cls.status === "ended" ? "Class Session Completed" : "Authorized Video Classroom Ready"}
                  </h2>
                  <p className="text-xs text-slate-300">
                    {cls.status === "ended"
                      ? "Review teacher feedback notes and learning resources from this session on the right."
                      : role === "student" && (accessState.waitingForTeacher || cls.status === "scheduled")
                        ? "Your teacher will open the group classroom shortly. You can join as soon as the teacher starts the session."
                        : `Room ${accessState.roomCode} is ready. Join to connect with your class.`}
                  </p>
                </div>
                {cls.status !== "ended" && !(role === "student" && cls.status !== "live") && (
                  <button
                    type="button"
                    disabled={!accessState.verified}
                    onClick={joinClass}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-6 py-3 text-sm font-bold text-white shadow-lg"
                  >
                    <Play className="h-4 w-4" /> Join Live Classroom
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Native Video Control Toolbar */}
          {joined && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-100 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={toggleAudio}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                    micMuted ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                  }`}
                >
                  {micMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {micMuted ? "Unmute Mic" : "Mute Mic"}
                </button>
                <button
                  type="button"
                  onClick={toggleVideo}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                    camOff ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                  }`}
                >
                  {camOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                  {camOff ? "Start Camera" : "Stop Camera"}
                </button>
                {(role === "teacher" || role === "admin") && <button
                  type="button"
                  onClick={toggleShareScreen}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                    sharingScreen ? "bg-cyan-100 text-cyan-800" : "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                  }`}
                >
                  <MonitorUp className="h-4 w-4" />
                  {sharingScreen ? "Stop Share" : "Share Screen"}
                </button>}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                {participants.map((p) => (
                  <span key={p.id} className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
                    {p.name} ({p.role})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Teacher Feedback & Completed Summary Banner (visible to both Student & Teacher) */}
          {(cls.session_summary || attendanceRecord) && (
            <div className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold">Session Notes &amp; Attendance</h2>
                {attendanceRecord && <StatusBadge status={attendanceRecord.status} />}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {cls.session_summary || "Attendance recorded."}
              </p>
            </div>
          )}
        </div>

        {/* Right Panel: Live Meeting Chat, Class Materials, and Teacher Session Management */}
        <div className="flex h-[560px] flex-col overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-3 border-b border-slate-100 p-2 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSideTab("chat")}
              className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold ${
                sideTab === "chat" ? "bg-blue-700 text-white" : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" /> Chat
            </button>
            <button
              type="button"
              onClick={() => setSideTab("materials")}
              className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold ${
                sideTab === "materials" ? "bg-blue-700 text-white" : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <FileText className="h-3.5 w-3.5" /> Files ({materials.length})
            </button>
            <button
              type="button"
              onClick={() => setSideTab("manage")}
              className={`inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold ${
                sideTab === "manage" ? "bg-blue-700 text-white" : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <Users className="h-3.5 w-3.5" /> {role === "student" ? "People" : "Manage"}
            </button>
          </div>

          {sideTab === "chat" && (
            <>
              <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
                {chatMessages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-slate-400">
                    Share live links, formulas, or questions with participants in this room.
                  </p>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id} className="rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-slate-950">
                      <div className="flex items-center justify-between font-bold">
                        <span>{m.senderName}</span>
                        <span className="text-[10px] font-normal text-slate-400">
                          {new Date(m.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700 dark:text-slate-300">{m.text}</p>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={sendRoomChat} className="flex gap-2 border-t border-slate-100 p-3 dark:border-slate-800">
                <input
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="In-class message..."
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-950"
                />
                <button type="submit" className="rounded-xl bg-blue-700 px-3 py-2 text-white">
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </>
          )}

          {sideTab === "materials" && (
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {(role === "teacher" || role === "admin") && (
                <form onSubmit={uploadResource} className="space-y-2 rounded-2xl border border-blue-100 bg-[#F0F7FF] p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div className="text-xs font-bold">Upload Resource for Class</div>
                  <input
                    value={matTitle}
                    onChange={(e) => setMatTitle(e.target.value)}
                    placeholder="Resource title (e.g., Worksheet 3)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="file"
                    onChange={(e) => setMatFile(e.target.files?.[0] ?? null)}
                    className="w-full text-[11px]"
                  />
                  <button
                    type="submit"
                    disabled={!matFile || loading}
                    className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-blue-700 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" /> Share Resource
                  </button>
                </form>
              )}

              {materials.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">No class resources attached yet.</p>
              ) : (
                materials.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 text-xs dark:border-slate-800">
                    <div className="min-w-0">
                      <div className="truncate font-bold">{m.title}</div>
                      <div className="truncate text-[11px] text-slate-400">{m.file_name}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadMaterial(m.file_path)}
                      className="rounded-lg bg-blue-50 p-2 text-blue-700 dark:bg-blue-950 dark:text-cyan-300"
                      title="Download"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {sideTab === "manage" && (
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">Participants Present</div>
                {participants.length === 0 ? (
                  <p className="text-xs text-slate-400">Connecting presence...</p>
                ) : (
                  participants.map((p) => (
                    <div key={p.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950">
                      <span className="font-semibold">{p.name}</span>
                      <StatusBadge status={p.role} />
                    </div>
                  ))
                )}
              </div>

              {(role === "teacher" || role === "admin") && cls.status !== "ended" && (
                <form onSubmit={completeSession} className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="text-xs font-bold">End Class, Attendance &amp; Feedback</div>
                  <select
                    value={attendance}
                    onChange={(e) => setAttendance(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="present">Present</option>
                    <option value="late">Late</option>
                    <option value="absent">Absent</option>
                    <option value="excused">Excused</option>
                  </select>
                  <textarea
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    placeholder="Session notes, feedback, and next study goals..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    {loading ? "Completing..." : "End Class & Save Record"}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
