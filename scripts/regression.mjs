// Case 7 keeps the specified extraDiscount: 15; workbook 1.1 returned 2364.36; the handoff expected 2253.10.
import { copyFile, mkdir, mkdtemp, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const entry = fileURLToPath(new URL("../packages/mcp-server/dist/index.js", import.meta.url));
const require = createRequire(entry);
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");

const CASES = [
  { name: "1-dentist-120mq-1visit", input: { service: "uffici", mq: 120, visitsPerWeek: 1 } },
  { name: "2-insurance-300mq-2visits-5pct", input: { service: "uffici", mq: 300, visitsPerWeek: 2, extraDiscount: 5 } },
  { name: "3-small-office-25mq-1visit", input: { service: "uffici", mq: 25, visitsPerWeek: 1 } },
  { name: "4-post-construction-90mq", input: { service: "fine_lavori", mq: 90 } },
  { name: "5-logistics-500mq-5visits-10pct", input: { service: "uffici", mq: 500, visitsPerWeek: 5, extraDiscount: 10 } },
  { name: "6-office-100mq-3visits-5pct", input: { service: "uffici", mq: 100, visitsPerWeek: 3, extraDiscount: 5 } },
  { name: "7-office-100mq-3visits-5pct-10pct-extra", input: { service: "uffici", mq: 100, visitsPerWeek: 3, extraDiscount: 15 } },
];
const numbers = ["prezzoIntervento", "passaggi", "imponibilePrimaSconto", "scontoTier",
  "imponibileTier", "scontoExtra", "imponibile", "iva", "totale"];

async function collect() {
  const client = new Client({ name: "quotem4tic-regression", version: "1.0" });
  const transport = new StdioClientTransport({ command: process.execPath, args: [entry], stderr: "inherit" });
  try {
    await client.connect(transport);
    const cases = [];
    for (const { name, input } of CASES) {
      const result = await client.callTool({ name: "calculate_quote", arguments: input }, undefined, { timeout: 45_000 });
      const data = result.structuredContent;
      if (result.isError || data?.ok !== true || !Array.isArray(data.errors) || data.errors.length) {
        throw new Error(name + ": " + JSON.stringify(result.content));
      }
      if (data.listinoVersion !== "1.1") throw new Error(name + ": unexpected workbook version " + data.listinoVersion);
      const output = { ok: data.ok, errors: data.errors };
      for (const key of numbers) {
        if (!Number.isFinite(data[key])) throw new Error(name + ": invalid " + key);
        output[key] = data[key];
      }
      output.listinoVersion = data.listinoVersion;
      if (data.visitsPerWeek !== input.visitsPerWeek) throw new Error(name + ": unexpected visitsPerWeek");
      if (data.visitsPerWeek !== undefined) output.visitsPerWeek = data.visitsPerWeek;
      cases.push({ name, input, output });
    }
    return { workbookVersion: "1.1", generatedAt: new Date().toISOString(), cases };
  } finally {
    await client.close();
  }
}

async function main() {
  const data = fileURLToPath(new URL("../data", import.meta.url));
  const scratch = await mkdtemp(join(tmpdir(), "quotem4tic-regression-"));
  let mounted = false;
  let baseline;
  try {
    await copyFile(new URL("../config/examples/cleaning/workbook.xlsx", import.meta.url), join(scratch, "nitida.xlsx"));
    // The current server resolves data relative to its entry. An exclusive junction
    // exposes this run's copy and prevents replacement of an existing data directory.
    await symlink(scratch, data, "junction");
    mounted = true;
    baseline = await collect();
  } finally {
    if (mounted) await unlink(data);
    await rm(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
  const json = JSON.stringify(baseline, null, 2);
  if (!process.argv.includes("--write")) return console.log(json);
  const docs = fileURLToPath(new URL("../docs/", import.meta.url));
  await mkdir(docs, { recursive: true });
  const temporary = join(docs, randomUUID() + ".tmp");
  try {
    await writeFile(temporary, json + "\n", { flag: "wx" });
    await rename(temporary, join(docs, "regression-baseline.json"));
  } finally {
    await rm(temporary, { force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
