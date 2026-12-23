import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const mobileDir = path.resolve(import.meta.dirname, "..");
const expoCli = path.join(mobileDir, "node_modules", "expo", "bin", "cli");
const trustedCa = path.join(
  process.env.LOCALAPPDATA || "",
  "Mentora",
  "certs",
  "avg-web-shield-root.pem"
);

// Trust the machine's local HTTPS inspection CA for Metro's Node HTTPS requests.
if (process.platform === "win32" && !process.env.NODE_EXTRA_CA_CERTS && fs.existsSync(trustedCa)) {
  process.env.NODE_EXTRA_CA_CERTS = trustedCa;
}

const child = spawn(process.execPath, [expoCli, "start", ...process.argv.slice(2)], {
  cwd: mobileDir,
  stdio: "inherit",
  env: process.env,
});

child.on("error", (error) => {
  process.stderr.write(`${error.message}\n`);
});

const shutdown = () => child.kill("SIGINT");
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

child.on("exit", (code) => process.exit(code ?? 0));
