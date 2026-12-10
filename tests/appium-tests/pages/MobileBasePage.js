class MobileBasePage {
  constructor(client) {
    this.client = client;
  }

  byText(text) {
    return this.client.$(`android=new UiSelector().textContains("${text}")`);
  }

  byDesc(desc) {
    return this.client.$(`~${desc}`);
  }

  async waitAndClick(selector, timeout = 8000) {
    const el = await this.client.$(selector);
    await el.waitForDisplayed({ timeout });
    await el.click();
    return el;
  }

  async waitAndType(selector, text, timeout = 8000) {
    const el = await this.client.$(selector);
    await el.waitForDisplayed({ timeout });
    await el.setValue(text);
    return el;
  }

  async scrollVertical(down = true) {
    const size = await this.client.getWindowSize();
    const startY = down ? Math.floor(size.height * 0.78) : Math.floor(size.height * 0.3);
    const endY = down ? Math.floor(size.height * 0.25) : Math.floor(size.height * 0.78);
    await this.client
      .action("pointer")
      .move({ x: Math.floor(size.width * 0.5), y: startY })
      .down()
      .pause(150)
      .move({ duration: 400, x: Math.floor(size.width * 0.5), y: endY })
      .up()
      .perform();
  }

  async pressSystemBack() {
    await this.client.back();
  }

  async toggleOrientation(target = "LANDSCAPE") {
    await this.client.setOrientation(target);
    return this.client.getOrientation();
  }

  async backgroundAndForeground(seconds = 2) {
    await this.client.background(seconds);
  }
}

module.exports = { MobileBasePage };
