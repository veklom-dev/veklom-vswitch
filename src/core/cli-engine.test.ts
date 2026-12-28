import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCliInput,
  validateInternalApiPath,
  findCliAutocomplete,
  CLI_COMMAND_CATALOG,
} from "./cli-engine";

test("parseCliInput handles commands, args, quoted strings, and empty input", () => {
  assert.equal(parseCliInput("   "), null);

  const simple = parseCliInput("api get /api/health");
  assert.ok(simple);
  assert.equal(simple.cmd, "api");
  assert.deepEqual(simple.args, ["get", "/api/health"]);
  assert.equal(simple.rest, "get /api/health");

  const quoted = parseCliInput('pilot "Flush secondary caches safely"');
  assert.ok(quoted);
  assert.equal(quoted.cmd, "pilot");
  assert.deepEqual(quoted.args, ["Flush secondary caches safely"]);
});

test("validateInternalApiPath allows clean /api/* routes and blocks SSRF, traversal, and recursion", () => {
  assert.deepEqual(validateInternalApiPath("/api/health"), { ok: true, path: "/api/health" });
  assert.deepEqual(validateInternalApiPath("/api/veklom/services"), {
    ok: true,
    path: "/api/veklom/services",
  });

  assert.equal(validateInternalApiPath("https://evil.example/api/health").ok, false);
  assert.equal(validateInternalApiPath("/api/../etc/passwd").ok, false);
  assert.equal(validateInternalApiPath("/api//evil.com").ok, false);
  assert.equal(validateInternalApiPath("/api/cli/exec").ok, false);
  assert.equal(validateInternalApiPath("/health").ok, false);
});

test("findCliAutocomplete matches command prefixes and catalog covers core + Sovereign lifecycle", () => {
  const matches = findCliAutocomplete("api get /api/v");
  assert.ok(matches.some((m) => m.includes("/api/veklom/services")));
  assert.ok(findCliAutocomplete("skies").includes("skies ready"));
  assert.ok(findCliAutocomplete("vek-asd").includes("vek-asd status"));
  assert.ok(findCliAutocomplete("activecore").includes("activecore status"));
  assert.ok(CLI_COMMAND_CATALOG.some((c) => c.command === "api"));
  assert.ok(CLI_COMMAND_CATALOG.some((c) => c.command === "veklom"));
  assert.ok(CLI_COMMAND_CATALOG.some((c) => c.command === "veklom-tui"));
  assert.ok(CLI_COMMAND_CATALOG.some((c) => c.command === "skies"));
  assert.ok(CLI_COMMAND_CATALOG.some((c) => c.command === "vek-asd"));
  assert.ok(CLI_COMMAND_CATALOG.some((c) => c.command === "activecore"));
  assert.ok(CLI_COMMAND_CATALOG.some((c) => c.command === "mcp"));
});
