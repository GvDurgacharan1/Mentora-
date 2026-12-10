const { MobileBasePage } = require("./MobileBasePage");

class MobileAuthPage extends MobileBasePage {
  get onboardingNextBtn() {
    return 'android=new UiSelector().textContains("Next")';
  }
  get getStartedBtn() {
    return 'android=new UiSelector().textContains("Get Started")';
  }
  get signInBtn() {
    return 'android=new UiSelector().textContains("Sign In")';
  }
  get googleSignInBtn() {
    return 'android=new UiSelector().textContains("Google")';
  }
  get forgotPasswordBtn() {
    return 'android=new UiSelector().textContains("Forgot")';
  }
  get studentRegisterBtn() {
    return 'android=new UiSelector().textContains("Student")';
  }
  get teacherRegisterBtn() {
    return 'android=new UiSelector().textContains("Teacher")';
  }
  get helpCentreLink() {
    return 'android=new UiSelector().textContains("Help Centre")';
  }
}

class MobileWorkspacePage extends MobileBasePage {
  get exploreTab() {
    return 'android=new UiSelector().text("Explore")';
  }
  get scheduleTab() {
    return 'android=new UiSelector().text("Schedule")';
  }
  get messagesTab() {
    return 'android=new UiSelector().text("Messages")';
  }
  get profileTab() {
    return 'android=new UiSelector().text("Profile")';
  }
  get bookSessionBtn() {
    return 'android=new UiSelector().textContains("Book")';
  }
  get resetFiltersBtn() {
    return 'android=new UiSelector().textContains("Reset")';
  }
  get logoutBtn() {
    return 'android=new UiSelector().textContains("Sign Out")';
  }
}

module.exports = { MobileAuthPage, MobileWorkspacePage };
