import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { scanMissionProfiles, loadMissionProfile, dispatchMission } from "./mission-catalog";

test("scanMissionProfiles & loadMissionProfile index hot-swappable .md task profiles", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "veklom-missions-"));
  try {
    const secDir = path.join(tmpDir, "security-force");
    const engDir = path.join(tmpDir, "phase1-engineering");
    fs.mkdirSync(secDir, { recursive: true });
    fs.mkdirSync(engDir, { recursive: true });

    fs.writeFileSync(
      path.join(secDir, "agent-102-security-commander.md"),
      "# Security Commander\nAudit perimeter and enforce fail-closed boundaries.\n"
    );
    fs.writeFileSync(
      path.join(engDir, "agent-008-security.md"),
      "# Engineering Security\nHardening APIs and reviewing PRs.\n"
    );

    const profiles = scanMissionProfiles(tmpDir);
    assert.equal(profiles.length, 2);
    assert.equal(profiles[0].id, "008");
    assert.equal(profiles[1].id, "102");
    assert.equal(profiles[1].title, "Security Commander");

    const loaded = loadMissionProfile("102", tmpDir);
    assert.ok(loaded);
    assert.match(loaded.content, /fail-closed boundaries/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("dispatchMission selects matching profile, routes tier, and enforces fail-closed Trust Ladder", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "veklom-dispatch-"));
  try {
    const secDir = path.join(tmpDir, "security-force");
    fs.mkdirSync(secDir, { recursive: true });
    fs.writeFileSync(
      path.join(secDir, "agent-102-security-commander.md"),
      "# Security Commander\nAudit security perimeter.\n"
    );

    const okRun = dispatchMission({ goal: "audit security perimeter" }, tmpDir);
    assert.equal(okRun.selectedProfile?.id, "102");
    assert.equal(okRun.status, "DISPATCHED");
    assert.equal(okRun.trustVerdict.httpStatus, 200);

    const blockedRun = dispatchMission(
      { goal: "delete_database now", action: "delete_database" },
      tmpDir
    );
    assert.equal(blockedRun.status, "BLOCKED");
    assert.equal(blockedRun.trustVerdict.httpStatus, 423);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
