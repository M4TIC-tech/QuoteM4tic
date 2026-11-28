// ─────────────────────────────────────────────────────────────────────
// Config lifecycle — read this before adding caching.
//
// loadActiveConfig() and loadExtractionSchema() intentionally read from
// disk on every call. Do NOT add memoization here. Callers that need
// startup-time caching (e.g. packages/backend/src/llm.ts) must do their
// own caching with an explicit "restart required" contract.
//
// The framework's user-facing rule is: edit config/active.json, restart
// the backend. GET /api/config picks up edits immediately (no cache);
// the LLM resource cache does not, which is why restart is required for
// the two to stay in sync. If you ever add caching here, that rule
// becomes "edit config, restart, and hope nothing else is cached".
// ─────────────────────────────────────────────────────────────────────
// Loads config/active.json and its referenced files. Paths are resolved from the repo root, not process CWD.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../", import.meta.url)));

export interface InputCellSpec {
  sheet: string;
  cell: string;
}

export interface OutputCellSpec {
  sheet: string;
  cell: string;
}

export interface LlmConfig {
  provider: string;
  model: string;
}

export interface ActiveConfig {
  vertical: string;
  name: string;
  branding: {
    company: string;
    tagline: string;
    location: string;
    documentTitle: string;
  };
  workbookPath: string;
  documentTemplate: string;
  extractionPrompt: string;
  extractionSchema: string;
  outputDirectory: string;
  sheets: {
    request: string;
    listino: string;
    calcolo: string;
    preventivo: string;
  };
  llm: LlmConfig;
  inputCells: Record<string, InputCellSpec>;
  outputCells: Record<string, OutputCellSpec>;
}

export interface ExtractionFieldValue {
  code: string;
  label: string;
  visitsPerWeekRule?: string;
}

export interface ExtractionField {
  name: string;
  type: string;
  required: boolean;
  nullable: boolean;
  min?: number;
  max?: number;
  integer?: boolean;
  values?: ExtractionFieldValue[];
  items?: { type: string; values?: Array<{ code: string; label: string }> };
}

export interface ExtractionSchema {
  fields: ExtractionField[];
}

function configPath(relativePath: string): string {
  return path.join(REPO_ROOT, "config", relativePath);
}

async function readConfigJson(relativePath: string): Promise<unknown> {
  const label = `config/${relativePath}`;
  let contents: string;
  try {
    contents = await readFile(configPath(relativePath), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(`${label} non trovato. Verifica la struttura del repository.`);
    }
    throw error;
  }

  try {
    return JSON.parse(contents) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`${label} non valido: ${error.message}.`);
    }
    throw error;
  }
}

export async function loadActiveConfig(): Promise<ActiveConfig> {
  return (await readConfigJson("active.json")) as ActiveConfig;
}

export async function loadExtractionSchema(active: ActiveConfig): Promise<ExtractionSchema> {
  return (await readConfigJson(active.extractionSchema)) as ExtractionSchema;
}

export function getServiceConfig(
  schema: ExtractionSchema,
  code: string,
): ExtractionFieldValue | undefined {
  const serviceField = schema.fields.find((f) => f.name === "service");
  return serviceField?.values?.find((v) => v.code === code);
}

export function requireBranding(active: ActiveConfig): ActiveConfig["branding"] {
  const b = active.branding;
  if (!b || !b.company || !b.tagline || !b.location || !b.documentTitle) {
    throw new Error("config/active.json: branding block incompleto (richiesti: company, tagline, location, documentTitle).");
  }
  return b;
}

export function requireSheets(active: ActiveConfig): ActiveConfig["sheets"] {
  const s = active.sheets;
  if (!s || !s.request || !s.listino || !s.calcolo || !s.preventivo) {
    throw new Error("config/active.json: sheets block incompleto (richiesti: request, listino, calcolo, preventivo).");
  }
  return s;
}

export function resolveOutputDirectory(active: ActiveConfig): string {
  return path.join(REPO_ROOT, active.outputDirectory);
}

export function resolveWorkbookPath(active: ActiveConfig): string {
  return configPath(active.workbookPath);
}

export function resolveExtractionPromptPath(active: ActiveConfig): string {
  return configPath(active.extractionPrompt);
}

export function resolveDocumentTemplatePath(active: ActiveConfig): string {
  return configPath(active.documentTemplate);
}
