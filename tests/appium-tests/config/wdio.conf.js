const path = require("path");

module.exports = {
  appiumServerUrl: process.env.APPIUM_URL || "http://127.0.0.1:4723",
  platformName: process.env.APPIUM_PLATFORM || "Android",
  automationName: process.env.APPIUM_AUTOMATION || "UiAutomator2",
  appPackage: "com.mentora.app",
  appActivity: "com.mentora.app.ui.MainActivity",
  apkPath: path.resolve(__dirname, "..", "..", "..", "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk"),
  mobileWebBaseUrl: process.env.MENTORA_MOBILE_WEB_URL || "http://10.0.2.2:3199",
  screenshotDir: path.resolve(__dirname, "..", "..", "test-reports", "screenshots"),
  implicitWaitMs: 6000,
};
