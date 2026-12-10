const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { remote } = require("webdriverio");
const config = require("../config/wdio.conf");

function findAndroidTool(subPath) {
  const localAppData = process.env.LOCALAPPDATA || "";
  const candidates = [
    path.join(localAppData, "Android", "Sdk", subPath),
    subPath.split(path.sep).pop(),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function probeAdbDevices(adbPath) {
  if (!adbPath) return [];
  try {
    const out = execFileSync(adbPath, ["devices"], { timeout: 6000 }).toString("utf8");
    return out
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("*") && /\tdevice$/.test(l))
      .map((l) => l.split("\t")[0]);
  } catch {
    return [];
  }
}

function probeAvailableAvds(emulatorPath) {
  if (!emulatorPath) return [];
  try {
    const out = execFileSync(emulatorPath, ["-list-avds"], { timeout: 5000 }).toString("utf8");
    return out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function probeAppiumServer(serverUrl) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${serverUrl}/status`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function setupAppiumSuite(repoRoot, baseUrl) {
  fs.mkdirSync(config.screenshotDir, { recursive: true });

  const adbExe = findAndroidTool(path.join("platform-tools", process.platform === "win32" ? "adb.exe" : "adb"));
  const emuExe = findAndroidTool(path.join("emulator", process.platform === "win32" ? "emulator.exe" : "emulator"));
  const attachedDevices = probeAdbDevices(adbExe);
  const availableAvds = probeAvailableAvds(emuExe);
  const serverReachable = await probeAppiumServer(config.appiumServerUrl);
  const apkBuilt = fs.existsSync(config.apkPath);

  const info = {
    serverUrl: config.appiumServerUrl,
    serverReachable,
    adbPath: adbExe || "NOT FOUND",
    attachedDevices,
    availableAvds,
    apkPath: apkBuilt ? config.apkPath : "Not built",
    deviceReady: serverReachable && attachedDevices.length > 0,
    baseUrl,
  };

  let client = null;
  if (info.deviceReady) {
    try {
      const url = new URL(config.appiumServerUrl);
      client = await remote({
        hostname: url.hostname,
        port: Number(url.port || 4723),
        path: url.pathname === "/" ? "/" : url.pathname,
        logLevel: "error",
        capabilities: {
          platformName: config.platformName,
          "appium:automationName": config.automationName,
          "appium:deviceName": attachedDevices[0],
          "appium:app": apkBuilt ? config.apkPath : undefined,
          "appium:appPackage": config.appPackage,
          "appium:appActivity": config.appActivity,
          "appium:noReset": false,
        },
      });
    } catch (err) {
      info.deviceReady = false;
      info.connectionError = err instanceof Error ? err.message : String(err);
      client = null;
    }
  }

  async function captureScreenshot(testId) {
    if (!client) return "";
    try {
      const outPath = path.join(config.screenshotDir, `${testId}.png`);
      await client.saveScreenshot(outPath);
      return path.relative(path.resolve(config.screenshotDir, "..", ".."), outPath).replace(/\\/g, "/");
    } catch {
      return "";
    }
  }

  async function teardown() {
    if (client) {
      await client.deleteSession().catch(() => {});
      client = null;
    }
  }

  return {
    client,
    info,
    captureScreenshot,
    teardown,
  };
}

module.exports = {
  setupAppiumSuite,
};
