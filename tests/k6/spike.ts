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

// Spike: settle at 5 VUs, jump to 100 VUs for 2m, then drop back to 5 VUs.
// Measures recovery behavior after a sudden burst while health and auth
// boundaries continue at low rate.
export const options: Options = {
  scenarios: {
    runtime: rampingVuScenario("runtimeIteration", STAGES.spike),
    health: constantVuScenario("healthIteration", PROFILE_DURATIONS.spike),
    auth: constantVuScenario("authIteration", PROFILE_DURATIONS.spike),
  },
  thresholds: THRESHOLDS.spike,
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
}

export function healthIteration(): void {
  runHealthIteration();
}

export function authIteration(data: MockFixture): void {
  runAuthIteration(data);
}
