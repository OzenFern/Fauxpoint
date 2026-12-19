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

// The log file keeps the full structured entries at debug level and below.
const fileStream = pino.destination({
  dest: "./logs/fauxpoint.log",
  sync: false,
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
