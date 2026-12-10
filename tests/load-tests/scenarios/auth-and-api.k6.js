import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

export const reqCounter = new Counter("mentora_api_requests");
export const apiLatency = new Trend("mentora_api_duration_ms");

const BASE_URL = __ENV.MENTORA_BASE_URL || "http://127.0.0.1:3199";
const PROFILE = __ENV.K6_PROFILE || "stress";

export const options =
  PROFILE === "spike"
    ? {
        stages: [
          { duration: "5s", target: 10 },
          { duration: "5s", target: 250 },
          { duration: "5s", target: 10 },
        ],
        thresholds: {
          http_req_duration: ["p(95)<3500"],
        },
      }
    : {
        vus: Number(__ENV.K6_VUS || 50),
        iterations: Number(__ENV.K6_ITERATIONS || 200),
        thresholds: {
          http_req_duration: [`p(95)<${Number(__ENV.K6_SLA_P95 || 3000)}`],
        },
      };

export default function () {
  const method = __ENV.K6_METHOD || "GET";
  const path = __ENV.K6_TARGET_PATH || "/api/health";
  const payload = __ENV.K6_BODY || null;

  const params = {
    headers: { "Content-Type": "application/json" },
    redirects: 0,
  };

  const res =
    method === "POST"
      ? http.post(`${BASE_URL}${path}`, payload || JSON.stringify({}), params)
      : http.get(`${BASE_URL}${path}`, params);

  reqCounter.add(1);
  apiLatency.add(res.timings.duration);

  check(res, {
    "no unhandled server 500": (r) => r.status !== 500,
  });
  sleep(0.02);
}
