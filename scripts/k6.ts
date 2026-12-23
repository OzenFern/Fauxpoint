import { existsSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseEnv } from "node:util";

const ROOT = resolve(import.meta.dir, "..");
const ENV_PATH = resolve(ROOT, ".env.k6");
const HOST = "127.0.0.1";
const READY_TIMEOUT_MS = 30_000;
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const TESTS = [
  {
    name: "smoke",
    file: "smoke.ts",
    summary: "1 VU / 30s — health + auth + mock lifecycle",
    rateLimit: 10_000,
  },
  {
    name: "load",
    file: "load.ts",
    summary: "ramp to 20 VUs, hold 5m",
    rateLimit: 50_000,
  },
  {
    name: "stress",
    file: "stress.ts",
    summary: "steps 20 → 50 → 100 → 200 VUs",
    rateLimit: 500_000,
  },
  {
    name: "spike",
    file: "spike.ts",
    summary: "5 → 100 → 5 VUs",
    rateLimit: 100_000,
  },
  {
    name: "soak",
    file: "soak.ts",
    summary: "10 VUs, SOAK_DURATION (default 20m)",
    rateLimit: 10_000,
  },
] as const;

type TestProfile = (typeof TESTS)[number];

const TEST_NAMES = TESTS.map((t) => t.name).join(", ");

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

function findTest(input: string): TestProfile | undefined {
  return TESTS.find(
    (t, i) =>
      input === String(i + 1) ||
      input === t.name ||
      input === t.file ||
      input === `tests/k6/${t.file}`,
  );
}

async function pickTest(arg: string | undefined): Promise<TestProfile> {
  if (arg) {
    return (
      findTest(arg) ??
      fail(`unknown test "${arg}" — expected one of: ${TEST_NAMES}`)
    );
  }

  if (!stdin.isTTY) {
    fail(
      "no test selected and stdin is not interactive — " +
        `run \`bun run k6 <name>\` with one of: ${TEST_NAMES}`,
    );
  }

  const rl = createInterface({ input: stdin, output: stdout });
  try {
    for (;;) {
      console.log("\nSelect a k6 test:");
      TESTS.forEach((t, i) => {
        console.log(`  ${i + 1}) ${t.name.padEnd(7)} ${t.summary}`);
      });

      const answer = (await rl.question("\n> ")).trim().toLowerCase();
      if (["q", "quit", "exit"].includes(answer)) process.exit(0);

      const match = findTest(answer);
      if (match) return match;
      console.log("Invalid selection — enter a number or test name.");
    }
  } finally {
    rl.close();
  }
}

// K6_PORT if set, otherwise whatever free port the OS hands out (port 0).
function getPort(): number {
  const requested = Number(process.env.K6_PORT || 0);
  try {
    const probe = Bun.listen({
      hostname: HOST,
      port: requested,
      socket: { data() {} },
    });
    const { port } = probe;
    probe.stop(true);
    return port;
  } catch {
    fail(`cannot listen on port ${requested} — change or unset K6_PORT`);
  }
}

async function waitForReady(
  url: string,
  server: Bun.Subprocess,
): Promise<boolean> {
  const alive = () => server.exitCode === null && server.signalCode === null;
  const deadline = Date.now() + READY_TIMEOUT_MS;

  while (Date.now() < deadline && alive()) {
    try {
      const res = await fetch(`${url}/health/ready`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok && alive()) return true;
    } catch {
      // server not up yet
    }
    await Bun.sleep(500);
  }
  return false;
}

// Throwaway Fauxpoint instance. The child autoloads .env for POSTGRES_URL and
// BETTER_AUTH_*. Logging is silent by default; LOG_LEVEL/LOG_FILE/LOG_REQUESTS
// in .env.k6 re-enable it, with file logs going to logs/k6.*.log so the main
// fauxpoint.*.log files stay clean (server stdout is ignored either way).
function startTestServer(rateLimit: number, port: number) {
  return Bun.spawn({
    cmd: [process.execPath, "src/index.ts"],
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOSTNAME: HOST,
      RUNTIME_RATE_LIMIT_MAX: String(rateLimit),
      LOG_LEVEL: fileEnv.LOG_LEVEL || "silent",
      LOG_FILE: fileEnv.LOG_FILE || "./logs/k6.log",
      LOG_REQUESTS: fileEnv.LOG_REQUESTS || "1",
    },
    stdin: "ignore",
    stdout: "ignore",
    stderr: "inherit",
  });
}

const fileEnv = existsSync(ENV_PATH)
  ? parseEnv(readFileSync(ENV_PATH, "utf8"))
  : {};
const API_KEY = fileEnv.API_KEY || process.env.API_KEY || "";

// BASE_URL in .env.k6 (or K6_BASE_URL) means "use my running server".
const externalBaseUrl = fileEnv.BASE_URL || process.env.K6_BASE_URL || "";

if (!API_KEY) {
  fail(
    `API_KEY not found in ${relative(ROOT, ENV_PATH)} or the environment. ` +
      "Copy .env.k6.example to .env.k6 and paste your fp_live_... key " +
      "(see docs/Self-Hosting.md#performance-tests-k6).",
  );
}

if (externalBaseUrl) {
  const { hostname } = new URL(externalBaseUrl);
  if (!LOCAL_HOSTS.includes(hostname)) {
    fail(`refusing to load test non-local host "${hostname}"`);
  }
}

const k6 =
  Bun.which("k6") ??
  fail(
    "k6 not found on PATH — install it or use the Docker command in docs/Self-Hosting.md.",
  );

const test = await pickTest(process.argv[2]);

let server: Bun.Subprocess | null = null;
let run: Bun.Subprocess | null = null;

// Ctrl+C reaches the children too, so let k6 finish and print its summary.
process.on("SIGINT", () => {
  if (!run) {
    server?.kill();
    process.exit(130);
  }
});
process.on("SIGTERM", () => {
  run?.kill();
  server?.kill();
  process.exit(143);
});

let baseUrl = externalBaseUrl;

if (externalBaseUrl) {
  console.log(`\nUsing external server at ${baseUrl}`);
  console.log(
    "note: if you see 429s, raise RUNTIME_RATE_LIMIT_MAX on that server",
  );
} else {
  const port = getPort();
  baseUrl = `http://${HOST}:${port}`;
  console.log(
    `\nStarting throwaway Fauxpoint server on ${baseUrl} ` +
      `(RUNTIME_RATE_LIMIT_MAX=${test.rateLimit})...`,
  );

  server = startTestServer(test.rateLimit, port);
  if (!(await waitForReady(baseUrl, server))) {
    server.kill();
    fail(
      `test server did not become ready at ${baseUrl} — check the output above, ` +
        "and that Postgres is running (docker compose up -d postgres)",
    );
  }
}

console.log(`Running k6 ${test.name}: tests/k6/${test.file} → ${baseUrl}\n`);

try {
  run = Bun.spawn([k6, "run", resolve(ROOT, "tests/k6", test.file)], {
    cwd: ROOT,
    env: { ...process.env, ...fileEnv, API_KEY, BASE_URL: baseUrl },
    stdio: ["inherit", "inherit", "inherit"],
  });
  process.exitCode = await run.exited;
} finally {
  server?.kill();
}
