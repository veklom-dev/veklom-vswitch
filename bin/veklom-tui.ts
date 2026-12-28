#!/usr/bin/env -S npx tsx
// VEKLOM Sovereign TUI entrypoint — invokes live `veklom-tui` snapshot against the running UACP v5 Control Plane.
import { spawnSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const cliEntry = path.join(__dirname, "veklom.ts");
const res = spawnSync(process.execPath, [
  path.resolve(__dirname, "../node_modules/tsx/dist/cli.mjs"),
  cliEntry,
  "veklom-tui",
  ...process.argv.slice(2),
], { stdio: "inherit" });

process.exit(res.status ?? 0);
