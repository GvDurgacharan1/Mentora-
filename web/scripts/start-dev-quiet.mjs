import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";

const webDir = path.resolve(import.meta.dirname, "..");
const nextBin = path.join(webDir, "node_modules", "next", "dist", "bin", "next");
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

const child = spawn(
  process.execPath,
  [nextBin, "dev", "--turbopack", "--hostname", "0.0.0.0", "--port", String(port)],
  {
    cwd: webDir,
    stdio: ["inherit", "pipe", "pipe"],
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      MENTORA_NEXT_DIST_DIR: process.env.MENTORA_NEXT_DIST_DIR || ".next-mentora-dev",
    },
  }
);

let announced = false;
let startupOutput = "";
const ansiPattern = /\u001b\[[0-9;]*m/g;
const actionableErrorPattern =
  /Failed to compile|Build failed|Unhandled|EADDRINUSE|Cannot find module|TypeError:|ReferenceError:/i;

function observeOutput(chunk) {
  const rawText = chunk.toString("utf8");
  const text = rawText.replace(ansiPattern, "");

  if (!announced) {
    startupOutput = (startupOutput + text).slice(-8000);
    const url = startupOutput.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d+/)?.[0];
    if (url) {
      announced = true;
      process.stdout.write(url.replace("127.0.0.1", "localhost") + "\n");
      startupOutput = "";
    }
  }

  if (actionableErrorPattern.test(text)) {
    process.stderr.write(rawText);
  }
}

child.stdout.on("data", observeOutput);
child.stderr.on("data", observeOutput);
child.on("error", (error) => {
  process.stderr.write(`${error.message}\n`);
});

const shutdown = () => child.kill("SIGINT");
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

child.on("exit", (code) => {
  if (!announced && code !== 0) {
    process.stderr.write(startupOutput || "The local web server could not start.\n");
  }
  process.exit(code ?? 0);
});
