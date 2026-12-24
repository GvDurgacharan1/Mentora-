const { BasePage, By } = require("./BasePage");

class AuthPage extends BasePage {
  constructor(driver, baseUrl) {
    super(driver, baseUrl);
  }

  get emailInput() {
    return By.css('input[type="email"]');
  }

  get loginIdentifierInput() {
    return By.css('input[autocomplete="username"], input[type="email"]');
  }

  get passwordInput() {
    return By.css('input[type="password"]');
  }

  get submitBtn() {
    return By.css('button[type="submit"]');
  }

  get googleBtn() {
    return By.xpath("//button[contains(.,'Continue with Google')]");
  }

  get forgotPasswordLink() {
    return By.css('a[href="/forgot-password"]');
  }

  get registerLink() {
    return By.css('a[href="/register"]');
  }

  get adminLoginLink() {
    return By.css('a[href="/admin/login"]');
  }

  get errorBanner() {
    return By.css("div.border-red-200, div.border-red-900, div.bg-red-50");
  }

  get studentNameInput() {
    return By.css('input[placeholder="Aarav Patel"]');
  }

  get phoneInput() {
    return By.css('input[type="tel"]');
  }

  get schoolInput() {
    return By.css('input[placeholder="State Institute of Technology"]');
  }

  get courseInput() {
    return By.css('input[placeholder="B.Sc. Computer Science"]');
  }

  get fileInput() {
    return By.css('input[type="file"]');
  }
}

module.exports = { AuthPage };
