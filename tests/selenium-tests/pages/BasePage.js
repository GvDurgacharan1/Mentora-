const { By, until, logging } = require("selenium-webdriver");
const config = require("../config/selenium.config");

class BasePage {
  constructor(driver, baseUrl) {
    this.driver = driver;
    this.baseUrl = baseUrl || config.baseUrl;
  }

  async visit(routePath, forceReload = false) {
    const targetUrl = routePath.startsWith("http") ? routePath : `${this.baseUrl}${routePath}`;
    const current = await this.driver.getCurrentUrl().catch(() => "");
    if (forceReload || current !== targetUrl) {
      await this.driver.get(targetUrl);
      await this.driver.wait(
        async () =>
          this.driver.executeScript(
            "return document.readyState === 'complete' && !document.querySelector('div.animate-pulse, [aria-label=\"Loading page\"]') && Array.from(document.querySelectorAll('h1')).some(function (el) { return !el.closest('[hidden]') && window.getComputedStyle(el).display !== 'none'; });"
          ),
        config.explicitWaitMs
      );
    }
    return this.driver.getCurrentUrl();
  }

  async waitForVisible(locator, timeout = config.explicitWaitMs) {
    const el = await this.driver.wait(until.elementLocated(locator), timeout);
    await this.driver.wait(until.elementIsVisible(el), timeout);
    return el;
  }

  async waitForAll(locator, timeout = config.explicitWaitMs) {
    await this.driver.wait(until.elementLocated(locator), timeout);
    return this.driver.findElements(locator);
  }

  async click(locator) {
    const el = await this.waitForVisible(locator);
    await this.driver.executeScript("arguments[0].scrollIntoView({block:'center'});", el);
    await el.click();
    return el;
  }

  async waitForUrl(matcher, timeout = config.explicitWaitMs) {
    await this.driver.wait(async () => {
      const current = await this.driver.getCurrentUrl().catch(() => "");
      return typeof matcher === "function" ? matcher(current) : current.includes(matcher);
    }, timeout);
    return this.driver.getCurrentUrl();
  }

  async clickAndWaitUrl(locator, matcher, timeout = config.explicitWaitMs) {
    await this.click(locator);
    return this.waitForUrl(matcher, timeout);
  }

  async typeText(locator, text, clearFirst = true) {
    const el = await this.waitForVisible(locator);
    if (clearFirst) {
      await el.clear();
    }
    await el.sendKeys(text);
    return el;
  }

  async getBodyText() {
    return this.driver.executeScript("return document.body ? document.body.innerText : '';");
  }

  async getTitle() {
    return this.driver.getTitle();
  }

  async setViewport(width, height) {
    await this.driver.manage().window().setRect({ width, height, x: 0, y: 0 });
  }

  async checkHorizontalOverflow() {
    return this.driver.executeScript(`
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth)
      };
    `);
  }

  async checkAccessibilityBasics() {
    return this.driver.executeScript(`
      const lang = document.documentElement.getAttribute('lang') || '';
      const h1s = Array.from(document.querySelectorAll('h1'));
      const imgs = Array.from(document.querySelectorAll('img'));
      const brokenImgs = imgs.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src);
      const missingAlts = imgs.filter(i => !i.getAttribute('alt') && i.getAttribute('alt') !== '').length;
      const buttons = Array.from(document.querySelectorAll('button'));
      const unlabeledButtons = buttons.filter(b => !(b.innerText || b.getAttribute('aria-label') || '').trim()).length;
      return {
        lang,
        h1Count: h1s.length,
        h1Text: h1s[0] ? h1s[0].innerText.trim() : '',
        imgCount: imgs.length,
        brokenImgs,
        missingAlts,
        unlabeledButtons
      };
    `);
  }

  async drainConsoleSevereErrors() {
    try {
      const entries = await this.driver.manage().logs().get(logging.Type.BROWSER);
      return entries
        .filter((e) => e.level === logging.Level.SEVERE)
        .map((e) => e.message);
    } catch {
      return [];
    }
  }
}

module.exports = { BasePage, By, until };
