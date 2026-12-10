import http from "k6/http";
import { check, sleep } from "k6";
import { Trend, Rate } from "k6/metrics";

export const mentoraLatency = new Trend("mentora_http_duration_ms");
export const mentoraErrorRate = new Rate("mentora_http_errors");

const BASE_URL = __ENV.MENTORA_BASE_URL || "http://127.0.0.1:3199";
const VUS = Number(__ENV.K6_VUS || 10);
const DURATION = __ENV.K6_DURATION || "5s";
const TARGET_PATH = __ENV.K6_TARGET_PATH || "/";

export const options = {
  vus: VUS,
  duration: DURATION,
  thresholds: {
    http_req_duration: [`p(95)<${Number(__ENV.K6_SLA_P95 || 2000)}`],
    http_req_failed: ["rate<0.02"],
  },
};

export default function () {
  const res = http.get(`${BASE_URL}${TARGET_PATH}`, { redirects: 0 });
  mentoraLatency.add(res.timings.duration);
  const ok = res.status === 200 || res.status === 307;
  mentoraErrorRate.add(!ok);
  check(res, {
    "status is expected 200 or 307": (r) => r.status === 200 || r.status === 307,
  });
  sleep(0.05);
}
