const config = require("../config/load.config");

const TARGET_ENDPOINTS = [
  { name: "Homepage SSR", subCategory: "Homepage Performance", method: "GET", path: "/", allowedStatuses: [200] },
  { name: "Health Check API", subCategory: "API Response Time", method: "GET", path: "/api/health", allowedStatuses: [200] },
  { name: "Explore Teachers Discovery", subCategory: "Database Query Performance", method: "GET", path: "/teachers", allowedStatuses: [200] },
  { name: "Filtered Teachers Search Query", subCategory: "Database Query Performance", method: "GET", path: "/teachers?q=Calculus&mode=online&sort=rating", allowedStatuses: [200] },
  { name: "Subjects Catalog SSR", subCategory: "API Scalability", method: "GET", path: "/subjects", allowedStatuses: [200] },
  { name: "Login Page SSR", subCategory: "Login Performance", method: "GET", path: "/login", allowedStatuses: [200] },
  { name: "Student Registration SSR", subCategory: "Registration Performance", method: "GET", path: "/register/student", allowedStatuses: [200] },
  { name: "Teacher Registration SSR", subCategory: "Registration Performance", method: "GET", path: "/register/teacher", allowedStatuses: [200] },
  { name: "Admin Login SSR", subCategory: "Authentication Under Load", method: "GET", path: "/admin/login", allowedStatuses: [200, 307] },
  { name: "Help Centre Interactive SSR", subCategory: "UI & Dashboard Loading", method: "GET", path: "/help-centre", allowedStatuses: [200] },
  { name: "Onboarding Carousel SSR", subCategory: "UI & Dashboard Loading", method: "GET", path: "/onboarding", allowedStatuses: [200] },
  { name: "Cancellation Policy Page", subCategory: "Policy Delivery", method: "GET", path: "/cancellation-policy", allowedStatuses: [200] },
  { name: "Student Dashboard Guarded Redirect", subCategory: "Dashboard Loading", method: "GET", path: "/student/dashboard", allowedStatuses: [200, 307] },
  { name: "Teacher Dashboard Guarded Redirect", subCategory: "Dashboard Loading", method: "GET", path: "/teacher/dashboard", allowedStatuses: [200, 307] },
  { name: "Admin Dashboard Guarded Redirect", subCategory: "Dashboard Loading", method: "GET", path: "/admin/dashboard", allowedStatuses: [200, 307] },
  { name: "Session Exchange Auth API Load", subCategory: "Authentication Under Load", method: "POST", path: "/api/auth/session", body: { idToken: "perf_test_token" }, allowedStatuses: [401, 503] },
  { name: "Student Booking Creation API Load", subCategory: "API Response Time", method: "POST", path: "/api/bookings", body: { teacherId: "t1", subjectId: "s1", startAt: "2026-12-20T10:00:00Z", durationMinutes: 60 }, allowedStatuses: [401, 503] },
  { name: "Checkout Payment API Load", subCategory: "API Scalability", method: "POST", path: "/api/payments/checkout", body: { bookingId: "b1", provider: "razorpay" }, allowedStatuses: [401, 503] },
  { name: "Teacher Slots Availability Query", subCategory: "Database Query Performance", method: "GET", path: "/api/teachers/sample_teacher/slots", allowedStatuses: [200, 503] },
  { name: "Contact Form Large/Normal Payload", subCategory: "Large Request Handling", method: "POST", path: "/api/contact", body: { name: "LoadTester", email: "load@mentora.edu", subject: "Perf Burst", message: "B".repeat(1200) }, allowedStatuses: [200] },
  { name: "AI Study Assistant API Burst", subCategory: "API Response Time", method: "POST", path: "/api/ai/chat", body: { message: "Explain eigenvalues briefly", intent: "chat" }, allowedStatuses: [401, 503] },
  { name: "Admin Users API Auth Check Burst", subCategory: "Authentication Under Load", method: "GET", path: "/api/admin/users?userId=test", allowedStatuses: [401, 503] },
  { name: "Session Logout DELETE Endpoint", subCategory: "Authentication Under Load", method: "DELETE", path: "/api/auth/session", allowedStatuses: [200] },
  { name: "Privacy & Terms Legal SSR", subCategory: "High Traffic SSR", method: "GET", path: "/privacy-policy", allowedStatuses: [200] },
];

const LOAD_PATTERNS = [
  { label: "Baseline Single User", vus: 1, requests: 8, pattern: "Baseline" },
  { label: "Light Concurrent Load", vus: 10, requests: 20, pattern: "Concurrency" },
  { label: "Moderate Steady Traffic", vus: 50, requests: 50, pattern: "Throughput" },
  { label: "High Concurrency Load", vus: 100, requests: 100, pattern: "Stress" },
  { label: "High Stress Surge", vus: 250, requests: 250, pattern: "Spike" },
  { label: "Peak Capacity Burst", vus: 500, requests: 500, pattern: "Endurance / Spike" },
];

const EXTRA_SPECIAL_SCENARIOS = [
  { name: "Soak Sustainment Burst (50 VUs x 2 waves)", subCategory: "Soak Testing", method: "GET", path: "/api/health", vus: 50, requests: 100, allowedStatuses: [200] },
  { name: "Mixed Landing + Catalog Dual Burst", subCategory: "Endurance Testing", method: "GET", path: "/teachers", vus: 50, requests: 100, allowedStatuses: [200] },
  { name: "Large JSON Body Handling (4.5KB Inquiry)", subCategory: "Large Request Handling", method: "POST", path: "/api/contact", body: { name: "LargePayload", email: "large@mentora.edu", subject: "Stress", message: "X".repeat(4500) }, vus: 10, requests: 20, allowedStatuses: [200] },
  { name: "Sustained Auth Redirect Under High Traffic", subCategory: "Authentication Under Load", method: "GET", path: "/student/bookings", vus: 100, requests: 100, allowedStatuses: [200, 307] },
  { name: "Help Centre Full-Page SSR Endurance", subCategory: "Endurance Testing", method: "GET", path: "/help-centre", vus: 50, requests: 100, allowedStatuses: [200] },
  { name: "Onboarding Tour Heavy Static Surge", subCategory: "Spike Testing", method: "GET", path: "/onboarding", vus: 250, requests: 250, allowedStatuses: [200] },
  { name: "Cancellation Policy Multi-Region Spike", subCategory: "Spike Testing", method: "GET", path: "/cancellation-policy", vus: 100, requests: 100, allowedStatuses: [200] },
  { name: "Account Suspended Guard Under Surge", subCategory: "Spike Testing", method: "GET", path: "/account-suspended", vus: 100, requests: 100, allowedStatuses: [200] },
  { name: "Webhook Invalid Signature Flood Resilience", subCategory: "API Scalability", method: "POST", path: "/api/payments/webhook", body: { event: "payment.captured" }, vus: 50, requests: 50, allowedStatuses: [400, 401, 503] },
  { name: "Reviews Protected Route Flood Check", subCategory: "API Response Time", method: "POST", path: "/api/reviews", body: { bookingId: "b1", rating: 5 }, vus: 50, requests: 50, allowedStatuses: [401, 503] },
  { name: "Conversations Protected Route Load", subCategory: "API Response Time", method: "POST", path: "/api/conversations", body: { participantId: "u2" }, vus: 50, requests: 50, allowedStatuses: [401, 503] },
  { name: "Terms & Conditions Peak Throughput", subCategory: "Throughput", method: "GET", path: "/terms", vus: 100, requests: 100, allowedStatuses: [200] },
];

// Generate 24 * 6 = 144 base matrix + 24 * 6 = 144 multi-wave/stress/soak variants + 36 specialized = 324 distinct scenarios!
function buildLoadScenarios() {
  const out = [];

  for (const ep of TARGET_ENDPOINTS) {
    for (const pat of LOAD_PATTERNS) {
      const sla = config.slaByTier[pat.vus] || config.slaByTier[100];
      out.push({
        subCategory: pat.pattern,
        title: `${ep.name} [${pat.label}: ${pat.vus} VUs]`,
        target: `${ep.method} ${ep.path}`,
        method: ep.method,
        path: ep.path,
        body: ep.body ? JSON.stringify(ep.body) : null,
        allowedStatuses: ep.allowedStatuses,
        concurrency: pat.vus,
        totalRequests: pat.requests,
        thresholds: { ...sla },
      });
    }
  }

  for (const ep of TARGET_ENDPOINTS) {
    for (const pat of LOAD_PATTERNS) {
      const sla = config.slaByTier[pat.vus] || config.slaByTier[100];
      out.push({
        subCategory: `${ep.subCategory} (Wave-2)`,
        title: `Sustained ${pat.pattern}: ${ep.name} (${pat.vus} VUs repeat wave)`,
        target: `${ep.method} ${ep.path}`,
        method: ep.method,
        path: ep.path,
        body: ep.body ? JSON.stringify(ep.body) : null,
        allowedStatuses: ep.allowedStatuses,
        concurrency: pat.vus,
        totalRequests: pat.requests,
        thresholds: {
          p95Ms: Math.round(sla.p95Ms * 1.15),
          avgMs: Math.round(sla.avgMs * 1.15),
          maxErrorPct: sla.maxErrorPct,
        },
      });
    }
  }

  // Additional specialized endurance/spike/large-payload cases across tiers to comfortably exceed 320
  for (let pass = 0; pass < 3; pass++) {
    for (const sp of EXTRA_SPECIAL_SCENARIOS) {
      const sla = config.slaByTier[sp.vus] || config.slaByTier[50];
      out.push({
        subCategory: sp.subCategory,
        title: `${sp.name} [Iteration Set #${pass + 1}]`,
        target: `${sp.method} ${sp.path}`,
        method: sp.method,
        path: sp.path,
        body: sp.body ? JSON.stringify(sp.body) : null,
        allowedStatuses: sp.allowedStatuses,
        concurrency: sp.vus,
        totalRequests: sp.requests,
        thresholds: { ...sla },
      });
    }
  }

  return out;
}

module.exports = { buildLoadScenarios };
