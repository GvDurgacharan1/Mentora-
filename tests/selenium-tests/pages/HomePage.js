const { BasePage, By } = require("./BasePage");

class HomePage extends BasePage {
  constructor(driver, baseUrl) {
    super(driver, baseUrl);
  }

  get themeToggleBtn() {
    return By.css('button[aria-label="Toggle color theme"]');
  }

  get heroHeading() {
    return By.css("h1");
  }

  get heroSearchInput() {
    return By.css('input[aria-label="Search teachers or subjects"]');
  }

  get heroSubjectSelect() {
    return By.css('form select[aria-label="Filter by subject"]');
  }

  get heroSearchSubmit() {
    return By.xpath("//button[contains(.,'Search Teachers')]");
  }

  get exploreTeachersBtn() {
    return By.css('a[href="/teachers"]');
  }

  get exploreSubjectsBtn() {
    return By.css('a[href="/subjects"]');
  }

  get faqButtons() {
    return By.css("button[aria-expanded]");
  }

  get navLinks() {
    return By.css("header nav a");
  }

  get footerLinks() {
    return By.css("footer a");
  }

  get mobileMenuBtn() {
    return By.css("header button.lg\\:hidden");
  }
}

module.exports = { HomePage };
