import app from "@/app.ts";
import { inAotBuild } from "elysia";
import { writeSync } from "node:fs";
import { closeLogger, logger } from "./libs/logger";
import { closeDatabase } from "@db/index.ts";
import { validateEnv } from "./env.ts";

// `bun run build` imports this module through the AOT plugin to capture the
// route table, so the process lifecycle only runs for real launches.
if (!inAotBuild()) {
  validateEnv();

  const port = Number(process.env.PORT ?? 3000);
  const hostname = process.env.HOSTNAME ?? "::";
  const bodySizeLimit = Number(process.env.MAX_REQUEST_BODY_SIZE);

  app.listen({
    port,
    hostname,
    maxRequestBodySize:
      Number.isFinite(bodySizeLimit) && bodySizeLimit > 0
        ? bodySizeLimit
        : 1024 * 1024, // 1 MiB
  });

  const boundHostname = app.server?.hostname ?? hostname;
  const displayHostname =
    boundHostname === "0.0.0.0" || boundHostname === "::"
      ? "localhost"
      : boundHostname;
  const appUrl = `${app.server?.protocol ?? "http"}://${displayHostname}:${app.server?.port ?? port}`;

  logger.info(
    { port: app.server?.port ?? port, hostname, pid: process.pid },
    "Fauxpoint server started",
  );
  logger.info(`Listening on ${appUrl}`);
  logger.info(`API documentation available at ${appUrl}/openapi`);

  const SHUTDOWN_TIMEOUT_MS = 10_000;

  let shuttingDown = false;

  async function shutdown(signal: string) {
    if (shuttingDown) return;

    shuttingDown = true;

    // `bun --watch` on Windows hard-exits the process before async work (and
    // buffered log writes) can finish, so announce the signal synchronously.
    writeSync(1, `\n[fauxpoint] Received ${signal}, shutting down...\n`);
    logger.info({ signal }, "Shutdown initiated");

    // Force the process to exit if graceful cleanup takes too long.
    const forceExit = setTimeout(() => {
      logger.error(
        { signal, timeoutMs: SHUTDOWN_TIMEOUT_MS },
        "Graceful shutdown timed out; forcing exit",
      );
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);

    let exitCode = 0;

    try {
      // Stop accepting new requests and wait for active ones to finish.
      await app.stop();

      // Close the PostgreSQL connection pool.
      await closeDatabase();

      logger.info("Shutdown completed");
    } catch (error) {
      logger.error({ err: error, signal }, "Shutdown failed");
      exitCode = 1;
    } finally {
      // Flush pending log writes; closeLogger is synchronous and bounded.
      closeLogger();
      clearTimeout(forceExit);
    }

    process.exit(exitCode);
  }

  process.on("unhandledRejection", (reason) => {
    logger.error({ err: reason }, "Unhandled promise rejection");
  });

  process.on("uncaughtException", (error) => {
    logger.fatal({ err: error }, "Uncaught exception");
    void shutdown("uncaughtException");
  });

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"] as const) {
    process.on(signal, () => void shutdown(signal));
  }
}

export { app };
