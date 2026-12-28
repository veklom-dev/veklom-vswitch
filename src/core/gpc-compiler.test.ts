import test from "node:test";
import assert from "node:assert/strict";
import { compileGpcPipeline, DEMO_GPC_GRAPH, type GpcPipelineGraph } from "./gpc-compiler";

test("compileGpcPipeline compiles DEMO_GPC_GRAPH into valid topological order, waves, and Python", () => {
  const result = compileGpcPipeline(DEMO_GPC_GRAPH);
  assert.equal(result.ok, true);
  assert.deepEqual(result.executionOrder, [
    "ingest_telemetry",
    "filter_fast_lane",
    "select_columns",
    "aggregate_by_tenant",
    "export_parquet",
  ]);
  assert.equal(result.parallelLevels.length, 5);
  assert.ok(result.pythonCode.includes("import pandas as pd"));
  assert.ok(result.pythonCode.includes("def run_pipeline() -> dict:"));
  assert.ok(result.pythonCode.includes("to_parquet"));
});

test("compileGpcPipeline detects DAG cycles and refuses compilation", () => {
  const cyclic: GpcPipelineGraph = {
    name: "cyclic_bad",
    nodes: [
      { id: "a", type: "CsvFileInput", config: { path: "in.csv" } },
      { id: "b", type: "FilterRows", config: { column: "x", operator: ">", value: 1 } },
      { id: "c", type: "SelectColumns", config: { columns: ["x"] } },
    ],
    edges: [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
      { source: "c", target: "b" },
    ],
  };
  const result = compileGpcPipeline(cyclic);
  assert.equal(result.ok, false);
  assert.ok(result.errors[0].includes("Cycle detected"));
});

test("compileGpcPipeline groups independent branches into parallel execution waves and safely escapes strings", () => {
  const diamond: GpcPipelineGraph = {
    name: "parallel_diamond",
    nodes: [
      { id: "src", type: "CsvFileInput", config: { path: 'bad"); __import__("os").system("id"); ("' } },
      { id: "branch_1", type: "FilterRows", config: { column: "latency_us", operator: "<", value: 100 } },
      { id: "branch_2", type: "DuckDBQuery", config: { sql: "SELECT * FROM input_df LIMIT 5" } },
    ],
    edges: [
      { source: "src", target: "branch_1" },
      { source: "src", target: "branch_2" },
    ],
  };
  const result = compileGpcPipeline(diamond);
  assert.equal(result.ok, true);
  assert.deepEqual(result.parallelLevels, [["src"], ["branch_1", "branch_2"]]);
  // Verify the untrusted path was strictly JSON-escaped inside quotes (no raw breakout)
  assert.ok(result.pythonCode.includes('pd.read_csv("bad\\"); __import__(\\"os\\").system(\\"id\\"); (\\"'));
});
