import { check, sleep } from "k6";
import http from "k6/http";
import { BASE_URL } from "../config/options.ts";
import { checkStatus } from "../helpers/checks.ts";

export function healthIteration(paceSeconds = 5): void {
  const live = http.get(`${BASE_URL}/health/live`, {
    tags: { name: "HealthLive" },
  });
  checkStatus(live, 200, "GET /health/live");
  check(live, {
    "GET /health/live reports alive": (r) => r.json("status") === "alive",
  });

  const ready = http.get(`${BASE_URL}/health/ready`, {
    tags: { name: "HealthReady" },
  });
  checkStatus(ready, 200, "GET /health/ready");
  check(ready, {
    "GET /health/ready reports ready": (r) => r.json("status") === "ready",
  });

  if (paceSeconds > 0) {
    sleep(paceSeconds);
  }
}
