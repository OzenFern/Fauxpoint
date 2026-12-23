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

// Stress: step VUs through 20 -> 50 -> 100 -> 200, holding ~45s at each
// level. Runtime iterations are unthrottled; health and auth boundaries keep
// a low-rate signal alive. Thresholds are deliberately lenient because the
// goal is finding the breaking point.
export const options: Options = {
  scenarios: {
    runtime: rampingVuScenario("runtimeIteration", STAGES.stress),
    health: constantVuScenario("healthIteration", PROFILE_DURATIONS.stress),
    auth: constantVuScenario("authIteration", PROFILE_DURATIONS.stress),
  },
  thresholds: THRESHOLDS.stress,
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
