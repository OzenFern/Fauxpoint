import pino from "pino";
import { formatters, serializers } from "@bogeychan/elysia-logger";

// Interactive terminals get human-readable output; pipes and CI get plain JSON.
const consoleStream = process.stdout.isTTY
  ? pino.transport({
      target: "pino-pretty",
      options: {
        colorize: true,
        translateTime: "SYS:standard",
        ignore: "pid,hostname",
      },
    })
  : pino.destination(1);

// The log file keeps the full structured entries at debug level and below,
// rotated at 10 MB with at most 3 files kept. LOG_FILE overrides the path
// (used by the k6 runner to keep test-run logs out of the main files).
const fileStream = pino.transport({
  target: "pino-roll",
  options: {
    file: process.env.LOG_FILE ?? "./logs/fauxpoint.log",
    size: "10m",
    limit: {
      count: 3,
      removeOtherLogFiles: true,
    },
    mkdir: true,
  },
});

export const logger = pino(
  {
    level:
      process.env.LOG_LEVEL ??
      (process.env.NODE_ENV === "test" ? "silent" : "debug"),
    base: {
      service: "fauxpoint",
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters,
    serializers,
    redact: [
      "password",
      "token",
      "apiKey",
      "headers.authorization",
      "headers.cookie",
    ],
  },
  pino.multistream([
    { level: "info", stream: consoleStream },
    { level: "debug", stream: fileStream },
  ]),
);

export function closeLogger(): void {
  for (const stream of [consoleStream, fileStream]) {
    try {
      stream.flushSync();
      stream.end();
    } catch (error) {
      // Best effort: logging must never prevent shutdown.
      logger.error({ err: error }, "Failed to flush or close a log stream");
    }
  }
}
