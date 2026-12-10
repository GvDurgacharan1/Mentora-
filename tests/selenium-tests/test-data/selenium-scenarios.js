const config = require("../config/selenium.config");

const INVALID_EMAILS = [
  "",
  "plainaddress",
  "missing-at.edu",
  "user@",
  "@mentora.edu",
  "user name@mentora.edu",
  "user@domain..com",
];

const SHORT_PASSWORDS = ["1", "123", "abc", "1234567"];

const EDUCATION_LEVELS = [
  "High School",
  "Undergraduate",
  "Graduate / Masters",
  "Doctorate",
  "Professional Certification",
];

const ACADEMIC_YEARS = [
  "1st Year",
  "2nd Year",
  "3rd Year",
  "4th Year",
  "Final / Thesis",
  "Continuing Education",
];

const SUBJECT_PILLS = [
  "Calculus & Linear Algebra",
  "Data Structures & Algorithms",
  "Full-Stack Web Engineering",
  "Quantum & Classical Physics",
  "Organic & Analytical Chemistry",
  "Academic Writing & Literature",
  "Macroeconomics & Econometrics",
  "Probability & Applied Statistics",
  "UI/UX Design & Product Systems",
  "Conversational Spanish & French",
];

const TEACHER_SORT_OPTIONS = [
  ["relevance", "Relevance"],
  ["rating", "Highest Rating"],
  ["price_asc", "Price: Low to High"],
  ["price_desc", "Price: High to Low"],
  ["experience", "Most Experienced"],
];

const TEACHER_MODES = ["online", "in_person", "hybrid"];

const HELP_CATEGORIES = [
  "All",
  "Booking & Calendar",
  "Payments & Refunds",
  "Educator Verification",
  "Live Classes",
  "Account & Security",
];

const HELP_SEARCH_TERMS = [
  ["double booking", "How does MENTORA prevent double booking"],
  ["Razorpay", "Stripe"],
  ["cancellation", "24+ hours"],
  ["verification", "pending verification"],
  ["classroom", "signed classroom access token"],
];

const PUBLIC_NAV_ROUTES = [
  { route: "/", h1Contains: "Personalized 1-on-1 Learning", label: "Home" },
  { route: "/onboarding", h1Contains: "Welcome to MENTORA", label: "Onboarding" },
  { route: "/teachers", h1Contains: "Explore Verified Teachers", label: "Explore Teachers" },
  { route: "/subjects", h1Contains: "Subjects", label: "Subjects" },
  { route: "/how-it-works", h1Contains: "How MENTORA Works", label: "How It Works" },
  { route: "/help-centre", h1Contains: "Help Centre", label: "Help Centre" },
  { route: "/about", h1Contains: "About MENTORA", label: "About" },
  { route: "/contact", h1Contains: "Contact MENTORA", label: "Contact" },
  { route: "/privacy-policy", h1Contains: "Privacy Policy", label: "Privacy Policy" },
  { route: "/terms", h1Contains: "Terms & Conditions", label: "Terms & Conditions" },
  { route: "/cancellation-policy", h1Contains: "Booking & Cancellation Policy", label: "Cancellation Policy" },
  { route: "/account-suspended", h1Contains: "Currently Suspended", label: "Account Suspended" },
  { route: "/login", h1Contains: "Welcome Back", label: "Login" },
  { route: "/register", h1Contains: "Join MENTORA", label: "Register" },
  { route: "/register/student", h1Contains: "Student Registration", label: "Student Register" },
  { route: "/register/teacher", h1Contains: "Teacher Onboarding", label: "Teacher Register" },
  { route: "/forgot-password", h1Contains: "Forgot Password", label: "Forgot Password" },
  { route: "/admin/login", h1Contains: "Admin Portal Sign In", label: "Admin Login" },
];

const ACCESSIBILITY_ROUTES = [
  "/",
  "/onboarding",
  "/teachers",
  "/subjects",
  "/how-it-works",
  "/help-centre",
  "/about",
  "/contact",
  "/privacy-policy",
  "/terms",
  "/cancellation-policy",
  "/account-suspended",
  "/login",
  "/register",
  "/register/student",
  "/register/teacher",
  "/forgot-password",
  "/reset-password",
  "/admin/login",
];

module.exports = {
  INVALID_EMAILS,
  SHORT_PASSWORDS,
  EDUCATION_LEVELS,
  ACADEMIC_YEARS,
  SUBJECT_PILLS,
  TEACHER_SORT_OPTIONS,
  TEACHER_MODES,
  HELP_CATEGORIES,
  HELP_SEARCH_TERMS,
  PUBLIC_NAV_ROUTES,
  ACCESSIBILITY_ROUTES,
  PROTECTED_ROUTES: config.protectedRoutes,
  VIEWPORTS: Object.values(config.viewports),
};
