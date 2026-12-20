import { t, type UnwrapSchema } from "elysia";

export const LiveResponse = t.Object({
  status: t.Literal("alive"),
  uptime: t.Number(),
  timestamp: t.String(),
});

export type LiveResponse = UnwrapSchema<typeof LiveResponse>;

export const DatabaseCheck = t.Object({
  status: t.Union([t.Literal("up"), t.Literal("down")]),
  latencyMs: t.Number(),
});

export const ReadyResponse = t.Object({
  status: t.Union([t.Literal("ready"), t.Literal("not_ready")]),
  checks: t.Object({
    database: DatabaseCheck,
  }),
  timestamp: t.String(),
});

export type ReadyResponse = UnwrapSchema<typeof ReadyResponse>;
