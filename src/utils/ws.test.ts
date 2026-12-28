import test from "node:test";
import assert from "node:assert/strict";
import { buildWebSocketUrl } from "./ws";

test("uses wss:// over https pages with current host and /ws path", () => {
  const url = buildWebSocketUrl({
    protocol: "https:",
    host: "ais-dev-example.us-west2.run.app",
  });
  assert.equal(url, "wss://ais-dev-example.us-west2.run.app/ws");
});

test("uses ws:// over http pages preserving host port", () => {
  const url = buildWebSocketUrl({
    protocol: "http:",
    host: "localhost:3000",
  });
  assert.equal(url, "ws://localhost:3000/ws");
});

test("normalizes custom WebSocket paths without leading slash", () => {
  const url = buildWebSocketUrl(
    { protocol: "https:", host: "example.com" },
    "events"
  );
  assert.equal(url, "wss://example.com/events");
});
