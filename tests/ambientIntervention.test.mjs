import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const COMPONENT_PATH = path.resolve(process.cwd(), "src/components/AmbientIntervention.tsx");

test("AmbientIntervention enforces strict fail-closed security invariants", () => {
  const source = fs.readFileSync(COMPONENT_PATH, "utf-8");

  // Forbidden self-approval, secret-injection, or password-collection patterns
  assert.equal(
    source.includes("AmbientInterventionResolved"),
    false,
    "Must never broadcast AmbientInterventionResolved"
  );
  assert.equal(
    /approved\s*:\s*true/.test(source),
    false,
    "Must never set or broadcast approved: true"
  );
  assert.equal(
    source.includes("vnp_injected"),
    false,
    "Must never reference or inject vnp_injected"
  );
  assert.equal(
    /type\s*=\s*["']password["']/.test(source),
    false,
    "Must never render a type=\"password\" field"
  );
  assert.equal(
    source.toLowerCase().includes("api_key"),
    false,
    "Must never collect or reference api_key in browser UI"
  );

  // Required fail-closed visibility invariants
  assert.equal(
    source.includes("NOT_VERIFIED"),
    true,
    "Must explicitly display NOT_VERIFIED status"
  );
  assert.equal(
    /fail-closed/i.test(source),
    true,
    "Must explicitly display fail-closed messaging"
  );
});
