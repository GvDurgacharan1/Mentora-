"use client";

import { useEffect, useRef, useState } from "react";
import { PhoneOff, Video } from "lucide-react";

interface JitsiApi {
  executeCommand: (command: string, ...args: unknown[]) => void;
  addListener: (event: string, listener: (payload: Record<string, unknown>) => void) => void;
  getIFrame?: () => HTMLIFrameElement;
  getParticipantsInfo?: () => Array<{ participantId?: string; displayName?: string }>;
  dispose: () => void;
}

function delegateMediaPermissions(api: JitsiApi, domain: string) {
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
    JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => JitsiApi;
  }
}

export function MobileJitsiRoom({
  classId,
  userId,
  userName,
  role,
  roomCode,
  jitsiDomain,
  accessToken,
  initialClassStatus,
  title,
}: {
  classId: string;
  userId: string;
  userName: string;
  role: string;
  roomCode: string;
  jitsiDomain: string;
  accessToken: string;
  initialClassStatus: string;
  title: string;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<JitsiApi | null>(null);
  const isTeacher = role === "teacher" || role === "admin";
  const [classStatus, setClassStatus] = useState(initialClassStatus);
  const isClassOver = classStatus === "ended" || classStatus === "cancelled";
  const canJoinVideo = classStatus === "live" || (isTeacher && classStatus === "scheduled");
  const [status, setStatus] = useState(
    !isTeacher && initialClassStatus === "scheduled"
      ? "Waiting for your teacher to start this class…"
      : "Connecting to your classroom…"
  );

  useEffect(() => {
    if (!["scheduled", "live"].includes(classStatus)) return;
    let active = true;
    const headers = {
      "x-classroom-user": userId,
      "x-classroom-token": accessToken,
    };
    const refreshStatus = async () => {
      try {
        const response = await fetch(`/api/classes/${classId}/access`, {
          headers,
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) {
          if ([401, 403, 409].includes(response.status)) {
            setClassStatus("cancelled");
            setStatus("Classroom access was revoked or expired.");
            apiRef.current?.executeCommand("hangup");
            return;
          }
          setStatus(data.error || "Could not check the class status. Return to the app and reopen the class.");
          return;
        }
        if (typeof data.classStatus === "string") {
          if (data.classStatus !== classStatus) {
            setClassStatus(data.classStatus);
            if (data.classStatus === "live") setStatus("Your teacher started the class. Connecting…");
            else if (data.classStatus === "ended" || data.classStatus === "cancelled") {
              setStatus("This class has ended.");
              apiRef.current?.executeCommand("hangup");
            }
          }
        }
      } catch {
        if (active) setStatus("Connection interrupted. Still waiting for your teacher…");
      }
    };

    void refreshStatus();
    const timer = window.setInterval(() => void refreshStatus(), 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [accessToken, classId, classStatus, userId]);

  useEffect(() => {
    let disposed = false;
    if (!canJoinVideo) {
      setStatus(isClassOver
        ? "This class has ended."
        : "Waiting for your teacher to start this class…");
      return;
    }
    const headers = {
      "Content-Type": "application/json",
      "x-classroom-user": userId,
      "x-classroom-token": accessToken,
    };
    const setPresence = (joined: boolean) => fetch(`/api/classes/${classId}/presence`, {
      method: "POST",
      headers,
      body: JSON.stringify({ joined }),
      keepalive: !joined,
    }).catch(() => {});
    const startRoom = () => fetch(`/api/classes/${classId}/start`, {
      method: "POST",
      headers,
      keepalive: true,
    }).then(async (response) => {
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setStatus(data.error || "The teacher could not start this class.");
      } else {
        setStatus("Live class started. Students can join now.");
      }
    }).catch(() => setStatus("The class is connected, but live notifications could not be sent."));

    const mount = () => {
      if (disposed || !window.JitsiMeetExternalAPI || !mountRef.current) return;
      const api = new window.JitsiMeetExternalAPI(jitsiDomain, {
        roomName: roomCode,
        parentNode: mountRef.current,
        width: "100%",
        height: "100%",
        userInfo: { displayName: isTeacher ? `MENTORA_TEACHER: ${userName}` : userName },
        configOverwrite: {
          prejoinPageEnabled: false,
          startWithAudioMuted: false,
          startWithVideoMuted: false,
          disableSelfView: !isTeacher,
          toolbarButtons: isTeacher
            ? ["microphone", "camera", "desktop", "participants-pane", "tileview", "settings", "security", "chat", "raisehand", "hangup"]
            : ["microphone", "camera", "chat", "raisehand", "hangup"],
        },
        interfaceConfigOverwrite: {
          SHOW_JITSI_WATERMARK: false,
          DISABLE_JOIN_LEAVE_NOTIFICATIONS: false,
        },
      });
      delegateMediaPermissions(api, jitsiDomain);
      apiRef.current = api;
      api.addListener("videoConferenceJoined", () => {
        setStatus(isTeacher ? "You are live. Students may join." : "Connected to your teacher.");
        void setPresence(true);
        if (isTeacher) {
          api.executeCommand("setTileView", true);
          void startRoom();
        } else {
          api.executeCommand("setTileView", false);
          api.executeCommand("toggleFilmStrip");
          const teacher = api.getParticipantsInfo?.().find((participant) => participant.displayName?.startsWith("MENTORA_TEACHER:"));
          if (teacher?.participantId) api.executeCommand("setLargeVideoParticipant", teacher.participantId);
        }
      });
      api.addListener("participantJoined", (participant) => {
        if (!isTeacher && String(participant.displayName || "").startsWith("MENTORA_TEACHER:") && participant.id) {
          api.executeCommand("setLargeVideoParticipant", participant.id);
          setStatus("Connected to your teacher.");
        }
      });
      api.addListener("videoConferenceLeft", () => {
        void setPresence(false);
        setStatus("You left the class.");
      });
    };

    if (window.JitsiMeetExternalAPI) mount();
    else {
      const script = document.createElement("script");
      script.src = `https://${jitsiDomain}/external_api.js`;
      script.async = true;
      script.referrerPolicy = "no-referrer";
      script.onload = mount;
      script.onerror = () => setStatus("Video room could not load. Close this page and try again.");
      document.body.appendChild(script);
    }

    const leaveOnClose = () => { void setPresence(false); };
    window.addEventListener("pagehide", leaveOnClose);
    return () => {
      disposed = true;
      window.removeEventListener("pagehide", leaveOnClose);
      void setPresence(false);
      try {
        apiRef.current?.executeCommand("hangup");
        apiRef.current?.dispose();
      } catch {
        // The browser can dispose the iframe before this cleanup runs.
      }
      apiRef.current = null;
    };
  }, [accessToken, canJoinVideo, classId, isClassOver, isTeacher, jitsiDomain, role, roomCode, userId, userName]);

  return (
    <main className="flex min-h-screen flex-col bg-slate-950 text-white">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <Video className="h-5 w-5 shrink-0 text-cyan-300" />
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold">{title}</h1>
            <p className="truncate text-xs text-slate-300">{status}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => apiRef.current?.executeCommand("hangup")}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold"
        >
          <PhoneOff className="h-4 w-4" /> Leave
        </button>
      </header>
      <div ref={mountRef} className="h-[calc(100dvh-58px)] min-h-0 flex-1" />
    </main>
  );
}
