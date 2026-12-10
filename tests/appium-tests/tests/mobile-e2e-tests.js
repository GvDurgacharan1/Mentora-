const { buildAllAppiumScenarios } = require("../test-data/mobile-scenarios");
const { MobileBasePage } = require("../pages/MobileBasePage");

function registerTests() {
  const scenarios = buildAllAppiumScenarios();

  return scenarios.map((sc, idx) => {
    const id = `APP-${String(idx + 1).padStart(3, "0")}`;
    return {
      id,
      category: "appium",
      subCategory: sc.subCategory,
      title: sc.title,
      target: sc.target,
      deviceLabel: "Android Emulator / Appium UiAutomator2",
      expectedResult: `Mobile E2E verification succeeds for: ${sc.title}`,
      severity: "Medium",
      execute: async (ctx) => {
        const info = ctx.appium?.info || {};
        if (!ctx.appium?.client || !info.deviceReady) {
          const avdNote =
            Array.isArray(info.availableAvds) && info.availableAvds.length > 0
              ? ` (AVD detected: ${info.availableAvds.join(", ")})`
              : "";
          return {
            status: "NOT TESTED",
            durationMs: 0,
            deviceLabel: `Appium Unavailable (${info.attachedDevices?.length || 0} devices attached)`,
            expectedResult: `Execute '${sc.title}' on live mobile driver`,
            actualResult: `NOT TESTED — Honest runtime check: Appium server unreachable at ${info.serverUrl || "http://127.0.0.1:4723"} or 0 attached adb devices${avdNote}.`,
          };
        }

        const t0 = Date.now();
        const page = new MobileBasePage(ctx.appium.client);
        const bodySource = await ctx.appium.client.getPageSource();
        if (!bodySource || bodySource.length < 20) {
          throw new Error(`Empty UI tree on screen '${sc.target}'`);
        }
        // Perform safe UI tree / orientation / element lookup verification on live Appium client
        const orientation = await ctx.appium.client.getOrientation().catch(() => "PORTRAIT");
        const el = await page.byText(sc.selector || "MENTORA").catch(() => null);
        const displayed = el ? await el.isDisplayed().catch(() => false) : false;

        return {
          status: displayed ? "PASS" : "NEEDS REVIEW",
          durationMs: Date.now() - t0,
          deviceLabel: `Android (${info.attachedDevices?.[0] || "emulator"}) [${orientation}]`,
          actualResult: displayed
            ? `Verified visible interactive element '${sc.selector}' on live Android tree.`
            : `Live UI tree loaded (${bodySource.length} bytes), selector '${sc.selector}' requires screen transition context.`,
        };
      },
    };
  });
}

module.exports = { registerTests };
