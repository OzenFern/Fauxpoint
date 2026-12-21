import { $ } from "bun";

const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(
  /\/+$/,
  "",
);

const specUrl = `${baseUrl}/openapi/json`;

const response = await fetch(specUrl);

if (!response.ok) {
  console.error(
    `Failed to fetch OpenAPI spec from ${specUrl}: ${response.status} ${response.statusText}`,
  );
  console.error(
    "Is the dev server running? Start it with `bun run dev` (or set BASE_URL).",
  );
  process.exit(1);
}

const spec = (await response.json()) as {
  paths?: Record<string, unknown>;
  components?: { securitySchemes?: Record<string, unknown> };
};

// The committed spec documents Fauxpoint's own API only. Better Auth's
// /api/auth/* endpoints are session-cookie based and are covered in
// docs/Authentication.md instead.
if (spec.paths) {
  for (const path of Object.keys(spec.paths)) {
    if (path.startsWith("/api/auth/")) delete spec.paths[path];
  }
}

// Drop security schemes that only the Better Auth operations referenced.
if (spec.components?.securitySchemes) {
  delete spec.components.securitySchemes.apiKeyCookie;
  delete spec.components.securitySchemes.bearerAuth;
}

const serialized = JSON.stringify(spec);
if (
  spec.components &&
  !serialized.includes('"$ref":"#/components/schemas/') &&
  !serialized.includes('"$ref": "#/components/schemas/')
) {
  // Component schemas are inlined by fromTypes(); drop unreferenced leftovers
  // (Better Auth's User/Session/Account/Verification/Apikey models).
  delete (spec.components as Record<string, unknown>).schemas;
}

await Bun.write("openapi.json", `${JSON.stringify(spec, null, 2)}\n`);

// Match the repo formatter so `bun run verify` passes on the generated file.
await $`bun fmt openapi.json`.quiet();

console.log(`Wrote openapi.json (${specUrl})`);
