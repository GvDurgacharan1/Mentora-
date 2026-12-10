const fs = require("fs");
const path = require("path");
const { Builder, logging } = require("selenium-webdriver");
const chrome = require("selenium-webdriver/chrome");
const config = require("../config/selenium.config");

async function setupSeleniumSuite(baseUrl) {
  fs.mkdirSync(config.screenshotDir, { recursive: true });

  const options = new chrome.Options();
  if (config.headless) {
    options.addArguments("--headless=new");
  }
  options.addArguments(
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    "--window-size=1440,900",
    "--disable-extensions"
  );

  const prefs = new logging.Preferences();
  prefs.setLevel(logging.Type.BROWSER, logging.Level.SEVERE);
  options.setLoggingPrefs(prefs);

  let driver = null;
  const info = {
    available: false,
    browserVersion: "",
    reason: "",
    baseUrl: baseUrl || config.baseUrl,
  };

  try {
    driver = await new Builder()
      .forBrowser("chrome")
      .setChromeOptions(options)
      .build();

    await driver.manage().setTimeouts({
      pageLoad: config.pageLoadTimeoutMs,
      script: 15000,
    });

    const caps = await driver.getCapabilities();
    info.available = true;
    info.browserVersion = caps.get("browserVersion") || caps.get("version") || "Chrome Headless";
  } catch (err) {
    info.available = false;
    info.reason = err instanceof Error ? err.message : String(err);
  }

  async function captureFailureScreenshot(testId) {
    if (!driver) return "";
    try {
      const data = await driver.takeScreenshot();
      const outPath = path.join(config.screenshotDir, `${testId}.png`);
      fs.writeFileSync(outPath, data, "base64");
      return path.relative(path.resolve(config.screenshotDir, "..", ".."), outPath).replace(/\\/g, "/");
    } catch {
      return "";
    }
  }

  async function teardown() {
    if (driver) {
      await driver.quit().catch(() => {});
      driver = null;
    }
  }

  return {
    driver,
    info,
    config,
    captureFailureScreenshot,
    teardown,
  };
}

module.exports = {
  setupSeleniumSuite,
};
