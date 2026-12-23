import { rm } from "node:fs/promises";
import { relative } from "node:path";
import { styleText } from "node:util";
import { aot } from "elysia/plugin/aot/bun";

const start = performance.now();

console.log(
  `\n${styleText(["bold", "cyan"], "◆ Fauxpoint")} ${styleText("dim", "building...")}\n`,
);

await rm("dist", { recursive: true, force: true });

try {
  const { outputs } = await Bun.build({
    entrypoints: ["src/index.ts"],
    outdir: "dist",
    target: "bun",
    sourcemap: "linked",
    minify: { whitespace: true, syntax: true },
    plugins: [aot("src/index.ts", { target: "bun" })],
    env: "disable",
  });

  const files = outputs.map((output) => ({
    path: relative(process.cwd(), output.path),
    size: `${(output.size / 1024 / 1024).toFixed(2)} MB`,
  }));

  const width = Math.max(...files.map((file) => file.path.length));

  for (const { path, size } of files) {
    const color = path.endsWith(".map") ? "dim" : "green";
    console.log(
      `  ${styleText(color, path.padEnd(width))}  ${styleText("yellow", size.padStart(10))}`,
    );
  }

  const ms = Math.round(performance.now() - start);
  console.log(
    `\n${styleText("green", "✓")} Built in ${styleText("bold", `${ms} ms`)}. No faux pas.\n`,
  );
} catch (error) {
  console.error(`${styleText("red", "✗ Build failed")}\n`);
  console.error(error);
  process.exit(1);
}
