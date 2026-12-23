import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";

const webDir = path.resolve(import.meta.dirname, "..");
const nextBin = path.join(webDir, "node_modules", "next", "dist", "bin", "next");
const buildIdPath = path.join(webDir, ".next", "BUILD_ID");
const port = Number(process.env.PORT || "3000");
const localTrustedCa = path.join(
  process.env.LOCALAPPDATA || "",
  "Mentora",
  "certs",
  "avg-web-shield-root.pem"
);

if (process.platform === "win32" && !process.env.NODE_EXTRA_CA_CERTS && fs.existsSync(localTrustedCa)) {
  process.env.NODE_EXTRA_CA_CERTS = localTrustedCa;
}

function isPortListening() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(300);
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

if (await isPortListening()) {
  process.stdout.write(`http://localhost:${port}\n`);
  process.exit(0);
}

if (!fs.existsSync(buildIdPath)) {
  const build = spawnSync(process.execPath, [nextBin, "build", "--turbopack"], {
    cwd: webDir,
    stdio: ["ignore", "ignore", "pipe"],
    encoding: "utf8",
  });
  if (build.status !== 0) {
    if (build.stderr) process.stderr.write(build.stderr);
    process.exit(build.status ?? 1);
  }
}

const child = spawn(process.execPath, [nextBin, "start", "-p", String(port)], {
  cwd: webDir,
  stdio: ["ignore", "pipe", "pipe"],
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
});

let printedLink = false;
const maybeAnnounce = (chunk) => {
  if (printedLink) return;
  const text = chunk.toString("utf8");
  if (text.includes("Ready") || text.includes(`:${port}`)) {
    printedLink = true;
    process.stdout.write(`http://localhost:${port}\n`);
  }
};

child.stdout.on("data", maybeAnnounce);
child.stderr.on("data", (chunk) => {
  const text = chunk.toString("utf8");
  if (text.includes("EADDRINUSE")) {
    if (!printedLink) {
      printedLink = true;
      process.stdout.write(`http://localhost:${port}\n`);
    }
    return;
  }
  if (!printedLink || /error/i.test(text)) {
    process.stderr.write(text);
  }
});

const shutdown = () => {
  child.kill("SIGINT");
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
