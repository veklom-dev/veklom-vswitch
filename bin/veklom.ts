#!/usr/bin/env -S npx tsx
// Sovereign VEKLOM Operator CLI (veklom / veklom-tui / skies / vek-asd / activecore)
// Connects directly to the live UACP v5 Control Plane API (/api/cli/exec).
// Zero mocks, zero local shell eval — every command runs through the live governed API lifecycle.

import readline from "readline";
import path from "path";

const DEFAULT_PORT = Number(
  process.env.VEKLOM_TERMINAL_PORT ||
    process.env.PORT ||
    (process.env.VEKLOM_LOCAL_MODE === "true" ? 4400 : 3000)
);
const BASE_URL = (process.env.VEKLOM_TERMINAL_URL || `http://127.0.0.1:${DEFAULT_PORT}`).replace(/\/+$/, "");

interface CliExecLine {
  tag: string;
  text: string;
}

interface CliExecResponse {
  id: string;
  command: string;
  exitCode: number;
  httpStatus?: number;
  durationMs: number;
  clear?: boolean;
  lines: CliExecLine[];
  data?: unknown;
  timestamp: string;
}

async function execRemoteCli(command: string, jsonOutput = false): Promise<number> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${BASE_URL}/api/cli/exec`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command }),
      signal: controller.signal,
    });
    const payload = (await res.json()) as CliExecResponse | { error?: string; message?: string };
    if (!res.ok) {
      const errMsg = "message" in payload && payload.message ? payload.message : `HTTP ${res.status}`;
      console.error(`[ERR] ${errMsg}`);
      return 1;
    }
    const execRes = payload as CliExecResponse;
    if (jsonOutput) {
      console.log(JSON.stringify(execRes, null, 2));
      return execRes.exitCode;
    }
    if (execRes.clear) {
      process.stdout.write("\x1Bc");
      return 0;
    }
    for (const line of execRes.lines) {
      console.log(`[${line.tag}] ${line.text}`);
    }
    const httpBadge = execRes.httpStatus ? ` HTTP=${execRes.httpStatus}` : "";
    console.log(`[SYS] exit=${execRes.exitCode}${httpBadge} duration=${execRes.durationMs}ms`);
    return execRes.exitCode;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[ERR] Could not reach Veklom-RealTerminal at ${BASE_URL}: ${msg}`);
    console.error(`[SYS] Start the server first (npm run start:local on :4400 or npm run dev on :3000).`);
    return 1;
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const invokedBin = path.basename(process.argv[1] || "veklom").replace(/\.(ts|js|mjs|cjs)$/, "");
  const rawArgs = process.argv.slice(2);
  const jsonFlagIndex = rawArgs.indexOf("--json");
  const jsonOutput = jsonFlagIndex >= 0;
  if (jsonFlagIndex >= 0) rawArgs.splice(jsonFlagIndex, 1);

  // One-shot mode if arguments are passed, or if invoked as veklom-tui
  if (rawArgs.length > 0 || invokedBin === "veklom-tui") {
    let command: string;
    if (invokedBin === "veklom-tui" && rawArgs.length === 0) {
      command = "veklom-tui";
    } else if (["skies", "vek-asd", "activecore"].includes(invokedBin)) {
      command = `${invokedBin} ${rawArgs.join(" ")}`.trim();
    } else {
      command = rawArgs.join(" ").trim();
    }
    const code = await execRemoteCli(command, jsonOutput);
    process.exit(code === 0 ? 0 : 1);
  }

  // Interactive REPL mode
  console.log(`VEKLOM SOVEREIGN CLI (${invokedBin}) -> ${BASE_URL}`);
  console.log(`Type 'help', 'status', 'api get /api/health', 'veklom-tui', 'skies ready', or 'exit'.`);

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "veklom@uacp-v5:~$ ",
  });

  rl.prompt();
  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      rl.prompt();
      return;
    }
    if (trimmed === "exit" || trimmed === "quit") {
      rl.close();
      return;
    }
    await execRemoteCli(trimmed, jsonOutput);
    rl.prompt();
  });

  rl.on("close", () => {
    process.exit(0);
  });
}

main();
