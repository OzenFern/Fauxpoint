import { sleep } from "k6";
import type { Options } from "k6/options";
import {
  PROFILE_DURATIONS,
  THRESHOLDS,
  constantVuScenario,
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

// Soak: 10 runtime VUs for SOAK_DURATION (default 20m), plus low-rate health
// and auth-boundary coverage. Moderate pacing (~2 req/s per VU) surfaces
// leaks, connection-pool exhaustion, or log-disk growth over time rather than
// peak throughput.
export const options: Options = {
  scenarios: {
    runtime: constantVuScenario("runtimeIteration", PROFILE_DURATIONS.soak, 10),
    health: constantVuScenario("healthIteration", PROFILE_DURATIONS.soak),
    auth: constantVuScenario("authIteration", PROFILE_DURATIONS.soak),
  },
  thresholds: THRESHOLDS.soak,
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
  sleep(0.5);
}

export function healthIteration(): void {
  runHealthIteration();
}

export function authIteration(data: MockFixture): void {
  runAuthIteration(data);
}
