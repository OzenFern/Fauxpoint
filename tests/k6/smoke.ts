import { sleep } from "k6";
import exec from "k6/execution";
import type { Options } from "k6/options";
import { THRESHOLDS, constantVuScenario } from "./config/options.ts";
import { expectStatuses } from "./helpers/checks.ts";
import { authIteration } from "./scenarios/auth.ts";
import { healthIteration } from "./scenarios/health.ts";
import {
  runMockLifecycle,
  runtimeIteration,
  setupMocks,
  teardownMocks,
  type MockFixture,
} from "./scenarios/mocks.ts";

// 1 VU for 30s: health and auth boundary checks plus one full mock lifecycle
// (create -> call -> update -> call -> delete -> call), then steady-state
// runtime calls. Management API-key calls stay minimal because keys are rate
// limited to 30 req/min.
export const options: Options = {
  scenarios: {
    smoke: constantVuScenario("smokeIteration", "30s"),
  },
  thresholds: THRESHOLDS.smoke,
};

// Intentional responses: 201 create, 204 delete, 401 unauthorized probes,
// and 404 not-found probes after delete / on unknown paths.
expectStatuses(200, 201, 204, 401, 404);

export function setup(): MockFixture {
  return setupMocks();
}

export function teardown(data: MockFixture | null | undefined): void {
  teardownMocks(data);
}

export function smokeIteration(data: MockFixture): void {
  healthIteration(0);
  authIteration(data, 0);

  if (exec.vu.iterationInInstance === 0) {
    runMockLifecycle(data);
  } else {
    runtimeIteration(data);
  }

  // Pace iterations so the 30 req/min API-key limit is never approached.
  sleep(2);
}
