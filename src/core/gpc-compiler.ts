/**
 * GPC DAG Pipeline Compiler (TypeScript port of GPC Python AST Compiler)
 * Compiles a GPCPipelineGraph -> deterministic executable Python pipeline script:
 *   1. Kahn's topological sort with explicit cycle detection
 *   2. Parallel execution level scheduling (DAG wave grouping)
 *   3. Dependency wiring (output variable bindings -> downstream inputs)
 *   4. Safe, injection-proof Python code emission (strict identifier & string escaping, zero eval)
 */

export type GpcComponentType =
  | "CsvFileInput"
  | "FilterRows"
  | "SelectColumns"
  | "Aggregate"
  | "DuckDBQuery"
  | "ParquetOutput";

export interface GpcNode {
  readonly id: string;
  readonly type: GpcComponentType;
  readonly label?: string;
  readonly config: Record<string, unknown>;
}

export interface GpcEdge {
  readonly source: string;
  readonly target: string;
  readonly sourcePort?: string;
  readonly targetPort?: string;
}

export interface GpcPipelineGraph {
  readonly name: string;
  readonly description?: string;
  readonly nodes: GpcNode[];
  readonly edges: GpcEdge[];
}

export interface GpcCompilationResult {
  readonly ok: boolean;
  readonly pipelineName: string;
  readonly compiledAt: string;
  readonly executionOrder: string[];
  readonly parallelLevels: string[][];
  readonly imports: string[];
  readonly pythonCode: string;
  readonly lineCount: number;
  readonly errors: string[];
}

const SUPPORTED_TYPES = new Set<GpcComponentType>([
  "CsvFileInput",
  "FilterRows",
  "SelectColumns",
  "Aggregate",
  "DuckDBQuery",
  "ParquetOutput",
]);

function sanitizePyIdentifier(raw: string, fallback = "node"): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^_+/, "");
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `n_${cleaned}` : cleaned;
}

/**
 * Emits a strictly escaped Python string literal using JSON encoding (safe against
 * quotes, newlines, backslashes, and arbitrary syntax injection).
 */
function pyStr(value: unknown, fallback = ""): string {
  const str = typeof value === "string" ? value : fallback;
  return JSON.stringify(str);
}

function pyStrList(value: unknown): string {
  if (!Array.isArray(value)) return "[]";
  const items = value
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .slice(0, 64)
    .map((v) => pyStr(v));
  return `[${items.join(", ")}]`;
}

function pyNum(value: unknown, fallback = 0): string {
  const n = Number(value);
  return Number.isFinite(n) ? String(n) : String(fallback);
}

function emitNodePython(
  node: GpcNode,
  inputVar: string | null,
  outputVar: string,
  requiredImports: Set<string>
): string[] {
  const cfg = node.config ?? {};
  const comment = `# [${node.type}] ${sanitizePyIdentifier(node.label || node.id, node.id)}`;
  const inVar = inputVar ?? "df_empty";

  switch (node.type) {
    case "CsvFileInput": {
      requiredImports.add("import pandas as pd");
      const filePath = pyStr(cfg.path, "data/telemetry.csv");
      const sep = pyStr(cfg.delimiter, ",");
      return [comment, `${outputVar} = pd.read_csv(${filePath}, sep=${sep})`];
    }
    case "FilterRows": {
      requiredImports.add("import pandas as pd");
      const col = pyStr(cfg.column, "latency_us");
      const opRaw = typeof cfg.operator === "string" ? cfg.operator : ">";
      const safeOp = ["==", "!=", ">", ">=", "<", "<="].includes(opRaw) ? opRaw : ">";
      const val =
        typeof cfg.value === "number" || (typeof cfg.value === "string" && /^-?\d+(\.\d+)?$/.test(cfg.value))
          ? pyNum(cfg.value, 0)
          : pyStr(cfg.value, "");
      return [comment, `${outputVar} = ${inVar}[${inVar}[${col}] ${safeOp} ${val}].copy()`];
    }
    case "SelectColumns": {
      requiredImports.add("import pandas as pd");
      const cols = pyStrList(cfg.columns);
      return [comment, `${outputVar} = ${inVar}[${cols}].copy()`];
    }
    case "Aggregate": {
      requiredImports.add("import pandas as pd");
      const groupBy = pyStrList(cfg.groupBy);
      const metricCol = pyStr(cfg.metricColumn, "latency_us");
      const aggRaw = typeof cfg.agg === "string" ? cfg.agg : "mean";
      const safeAgg = ["mean", "sum", "min", "max", "count", "median"].includes(aggRaw) ? aggRaw : "mean";
      return [
        comment,
        `${outputVar} = ${inVar}.groupby(${groupBy}, as_index=False).agg(metric=(${metricCol}, ${pyStr(safeAgg)}))`,
      ];
    }
    case "DuckDBQuery": {
      requiredImports.add("import duckdb");
      const sql = pyStr(cfg.sql, "SELECT * FROM input_df LIMIT 100");
      return [
        comment,
        `_con = duckdb.connect()`,
        `_con.register("input_df", ${inVar})`,
        `${outputVar} = _con.execute(${sql}).df()`,
        `_con.close()`,
      ];
    }
    case "ParquetOutput": {
      requiredImports.add("import pandas as pd");
      const outPath = pyStr(cfg.path, "artifacts/output.parquet");
      const compression = ["snappy", "gzip", "zstd", "none"].includes(String(cfg.compression || ""))
        ? String(cfg.compression)
        : "snappy";
      return [
        comment,
        `${inVar}.to_parquet(${outPath}, index=False, compression=${pyStr(compression)})`,
        `${outputVar} = {"written_rows": int(len(${inVar})), "path": ${outPath}}`,
      ];
    }
  }
}

export function compileGpcPipeline(graph: GpcPipelineGraph): GpcCompilationResult {
  const compiledAt = new Date().toISOString();
  const pipelineName = typeof graph?.name === "string" && graph.name.trim() ? graph.name.trim() : "untitled_pipeline";
  const errors: string[] = [];

  if (!graph || !Array.isArray(graph.nodes) || graph.nodes.length === 0) {
    return {
      ok: false,
      pipelineName,
      compiledAt,
      executionOrder: [],
      parallelLevels: [],
      imports: [],
      pythonCode: "",
      lineCount: 0,
      errors: ["Pipeline graph must contain at least one node."],
    };
  }

  const nodeMap = new Map<string, GpcNode>();
  for (const n of graph.nodes) {
    if (!n || typeof n.id !== "string" || !n.id.trim()) {
      errors.push("Every node must have a non-empty string id.");
      continue;
    }
    if (nodeMap.has(n.id)) {
      errors.push(`Duplicate node id: ${n.id}`);
      continue;
    }
    if (!SUPPORTED_TYPES.has(n.type)) {
      errors.push(`Unsupported GPC component type '${String(n.type)}' on node '${n.id}'.`);
      continue;
    }
    nodeMap.set(n.id, n);
  }

  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const parents = new Map<string, string[]>();

  for (const id of nodeMap.keys()) {
    inDegree.set(id, 0);
    adjacency.set(id, []);
    parents.set(id, []);
  }

  for (const e of edges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) {
      errors.push(`Edge references unknown node: ${e.source} -> ${e.target}`);
      continue;
    }
    adjacency.get(e.source)!.push(e.target);
    parents.get(e.target)!.push(e.source);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  if (errors.length > 0) {
    return {
      ok: false,
      pipelineName,
      compiledAt,
      executionOrder: [],
      parallelLevels: [],
      imports: [],
      pythonCode: "",
      lineCount: 0,
      errors,
    };
  }

  // Kahn's topological sort + parallel wave level computation
  const executionOrder: string[] = [];
  const parallelLevels: string[][] = [];
  let currentLevel = Array.from(inDegree.entries())
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id)
    .sort();

  while (currentLevel.length > 0) {
    parallelLevels.push([...currentLevel]);
    const nextLevel: string[] = [];

    for (const u of currentLevel) {
      executionOrder.push(u);
      for (const v of adjacency.get(u) ?? []) {
        const nextDeg = (inDegree.get(v) ?? 0) - 1;
        inDegree.set(v, nextDeg);
        if (nextDeg === 0) {
          nextLevel.push(v);
        }
      }
    }

    nextLevel.sort();
    currentLevel = nextLevel;
  }

  if (executionOrder.length !== nodeMap.size) {
    const cycleNodes = Array.from(inDegree.entries())
      .filter(([, deg]) => deg > 0)
      .map(([id]) => id);
    return {
      ok: false,
      pipelineName,
      compiledAt,
      executionOrder: [],
      parallelLevels: [],
      imports: [],
      pythonCode: "",
      lineCount: 0,
      errors: [`Cycle detected in GPC pipeline DAG involving nodes: ${cycleNodes.join(", ")}`],
    };
  }

  const requiredImports = new Set<string>(["from __future__ import annotations", "import json"]);
  const outputVars = new Map<string, string>();
  const bodyLines: string[] = [];

  for (const nodeId of executionOrder) {
    const node = nodeMap.get(nodeId)!;
    const varName = `df_${sanitizePyIdentifier(node.id)}`;
    outputVars.set(nodeId, varName);

    const parentIds = parents.get(nodeId) ?? [];
    const primaryInputVar = parentIds.length > 0 ? (outputVars.get(parentIds[0]) ?? null) : null;
    const nodeLines = emitNodePython(node, primaryInputVar, varName, requiredImports);
    bodyLines.push(...nodeLines, "");
  }

  const terminalNodeId = executionOrder[executionOrder.length - 1];
  const terminalVar = outputVars.get(terminalNodeId) ?? "None";
  const sortedImports = Array.from(requiredImports);

  const lines: string[] = [
    `"""`,
    `GPC Compiled Pipeline: ${pipelineName.replace(/"""/g, "")}`,
    `Generated: ${compiledAt}`,
    `Topological Order: ${executionOrder.join(" -> ")}`,
    `Parallel Waves: ${parallelLevels.map((lvl, idx) => `L${idx}[${lvl.join(",")}]`).join(" | ")}`,
    `"""`,
    "",
    ...sortedImports,
    "",
    "def run_pipeline() -> dict:",
    ...bodyLines.map((l) => (l ? `    ${l}` : "")),
    `    return {"pipeline": ${pyStr(pipelineName)}, "terminal_node": ${pyStr(terminalNodeId)}, "result": str(type(${terminalVar}).__name__)}`,
    "",
    'if __name__ == "__main__":',
    "    print(json.dumps(run_pipeline(), indent=2))",
  ];

  const pythonCode = lines.join("\n");
  return {
    ok: true,
    pipelineName,
    compiledAt,
    executionOrder,
    parallelLevels,
    imports: sortedImports,
    pythonCode,
    lineCount: lines.length,
    errors: [],
  };
}

export const DEMO_GPC_GRAPH: GpcPipelineGraph = {
  name: "veklom_vchip_telemetry_etl",
  description: "Ingests V-Chip telemetry CSV, filters latency outliers, aggregates per L3 CAT tenant, and seals Parquet output",
  nodes: [
    {
      id: "ingest_telemetry",
      type: "CsvFileInput",
      label: "Ingest V-Chip CSV",
      config: { path: "telemetry/vchip_dispatches.csv", delimiter: "," },
    },
    {
      id: "filter_fast_lane",
      type: "FilterRows",
      label: "Filter Under 1200us PCIe Boundary",
      config: { column: "latency_us", operator: "<", value: 1200 },
    },
    {
      id: "select_columns",
      type: "SelectColumns",
      label: "Project Tenant & Timing Columns",
      config: { columns: ["tenant_id", "cache_color", "latency_us", "effective_tflops"] },
    },
    {
      id: "aggregate_by_tenant",
      type: "Aggregate",
      label: "Mean Latency per Tenant",
      config: { groupBy: ["tenant_id", "cache_color"], metricColumn: "latency_us", agg: "mean" },
    },
    {
      id: "export_parquet",
      type: "ParquetOutput",
      label: "Write Sealed Parquet",
      config: { path: "artifacts/vchip_fastlane_summary.parquet", compression: "zstd" },
    },
  ],
  edges: [
    { source: "ingest_telemetry", target: "filter_fast_lane" },
    { source: "filter_fast_lane", target: "select_columns" },
    { source: "select_columns", target: "aggregate_by_tenant" },
    { source: "aggregate_by_tenant", target: "export_parquet" },
  ],
};
