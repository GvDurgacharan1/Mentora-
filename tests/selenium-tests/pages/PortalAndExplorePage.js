const { BasePage, By } = require("./BasePage");

class PortalAndExplorePage extends BasePage {
  constructor(driver, baseUrl) {
    super(driver, baseUrl);
  }

  // /teachers filters
  get teacherSearchInput() {
    return By.css('input[placeholder*="Search teacher"]');
  }
  get sortSelect() {
    return By.css('select[aria-label="Sort teachers"]');
  }
  get subjectFilter() {
    return By.css('select[aria-label="Filter by subject"]');
  }
  get qualificationFilter() {
    return By.css('select[aria-label="Filter by qualification"]');
  }
  get experienceFilter() {
    return By.css('select[aria-label="Filter by experience"]');
  }
  get modeFilter() {
    return By.css('select[aria-label="Filter by teaching mode"]');
  }

  // /help-centre selectors
  get helpSearchInput() {
    return By.css('input[type="search"]');
  }

  // /onboarding selectors
  get slideDots() {
    return By.css('button[aria-label^="Go to Step"]');
  }
  get skipToLoginLink() {
    return By.css('a[href="/login"]');
  }

  // /contact selectors
  get contactFormInputs() {
    return By.css("main form input");
  }
  get contactTextarea() {
    return By.css("main form textarea");
  }
  get contactSubmitBtn() {
    return By.css('main form button[type="submit"]');
  }
}

module.exports = { PortalAndExplorePage };
