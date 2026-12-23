import { sleep } from "k6";
import type { Options } from "k6/options";
import {
  PROFILE_DURATIONS,
  STAGES,
  THRESHOLDS,
  constantVuScenario,
  rampingVuScenario,
} from "./config/options.ts";
import { expectStatuses } from "./helpers/checks.ts";
import { authIteration as runAuthIteration } from "./scenarios/auth.ts";
import { healthIteration as runHealthIteration } from "./scenarios/health.ts";
import {
  runtimeIteration as runRuntimeIteration,
  setupMocks,
  teardownMocks,
  type MockFixture,
} from "./scenarios/mocks.ts";

// Sustained load: ramp to 20 VUs over 1m, hold for 5m, then ramp down. The
// runtime scenario drives most traffic; single-VU health and auth-boundary
// scenarios provide continuous coverage without materially changing load.
// Management API calls stay in setup/teardown — API keys are limited to
// 30 req/min.
//
// Requires RUNTIME_RATE_LIMIT_MAX raised above ~12k/min in .env, otherwise
// the 300 req/min default will produce 429s (see docs/Self-Hosting.md).
export const options: Options = {
  scenarios: {
    runtime: rampingVuScenario("runtimeIteration", STAGES.load),
    health: constantVuScenario("healthIteration", PROFILE_DURATIONS.load),
    auth: constantVuScenario("authIteration", PROFILE_DURATIONS.load),
  },
  thresholds: THRESHOLDS.load,
};

expectStatuses(200, 401);

export function setup(): MockFixture {
  return setupMocks();
}

export function teardown(data: MockFixture | null | undefined): void {
  teardownMocks(data);
}

export function runtimeIteration(data: MockFixture): void {
  runRuntimeIteration(data);
  // ~10 iterations/sec/VU keeps this in "sustained load" territory rather
  // than a stress profile.
  sleep(0.1);
}

export function healthIteration(): void {
  runHealthIteration();
}

export function authIteration(data: MockFixture): void {
  runAuthIteration(data);
}
