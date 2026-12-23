import "k6";
import type { Options, Stage } from "k6/options";

// All tests run against a local Fauxpoint instance
export const BASE_URL = (__ENV.BASE_URL || "http://localhost:3000").replace(
  /\/+$/,
  "",
);
export const API_KEY = __ENV.API_KEY || "";
export const SOAK_DURATION = __ENV.SOAK_DURATION || "20m";

export type Thresholds = NonNullable<Options["thresholds"]>;
export type Scenario = NonNullable<Options["scenarios"]>[string];

export const STAGES = {
  load: [
    { duration: "1m", target: 20 },
    { duration: "5m", target: 20 },
    { duration: "1m", target: 0 },
  ],
  stress: [
    { duration: "30s", target: 20 },
    { duration: "45s", target: 20 },
    { duration: "30s", target: 50 },
    { duration: "45s", target: 50 },
    { duration: "30s", target: 100 },
    { duration: "45s", target: 100 },
    { duration: "30s", target: 200 },
    { duration: "45s", target: 200 },
    { duration: "30s", target: 0 },
  ],
  spike: [
    { duration: "1m", target: 5 },
    { duration: "30s", target: 100 },
    { duration: "2m", target: 100 },
    { duration: "30s", target: 5 },
    { duration: "1m", target: 5 },
  ],
} satisfies Record<string, Stage[]>;

export const PROFILE_DURATIONS = {
  load: "7m",
  stress: "330s",
  spike: "5m",
  soak: SOAK_DURATION,
} as const;

export const THRESHOLDS = {
  smoke: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
    checks: ["rate>0.99"],
    "http_req_duration{name:RuntimeMock}": ["p(95)<500"],
    "http_req_duration{name:HealthReady}": ["p(95)<500"],
    "http_req_duration{name:AuthBoundary}": ["p(95)<500"],
  },
  load: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1000"],
    checks: ["rate>0.99"],
    "http_req_duration{name:RuntimeMock}": ["p(95)<1000"],
    "http_req_duration{name:HealthReady}": ["p(95)<500"],
    "http_req_duration{name:AuthBoundary}": ["p(95)<500"],
  },
  stress: {
    http_req_failed: ["rate<0.20"],
    http_req_duration: ["p(95)<5000"],
  },
  soak: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<1000", "p(99)<2000"],
    checks: ["rate>0.99"],
    "http_req_duration{name:RuntimeMock}": ["p(95)<1000", "p(99)<2000"],
    "http_req_duration{name:HealthReady}": ["p(95)<500"],
    "http_req_duration{name:AuthBoundary}": ["p(95)<500"],
  },
  spike: {
    http_req_failed: ["rate<0.10"],
    http_req_duration: ["p(95)<5000"],
    checks: ["rate>0.90"],
  },
} satisfies Record<string, Thresholds>;

export const constantVuScenario = (
  exec: string,
  duration: string,
  vus = 1,
): Scenario => ({
  executor: "constant-vus",
  exec,
  vus,
  duration,
});

export const rampingVuScenario = (
  exec: string,
  stages: Stage[],
  startVUs = 0,
): Scenario => ({
  executor: "ramping-vus",
  exec,
  startVUs,
  stages,
});
