import { accessSync, constants, existsSync, mkdirSync, statSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function getRepoRoot(): string {
  let directory = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(directory, "pnpm-workspace.yaml"))) {
    const parent = dirname(directory);
    if (parent === directory) {
      throw new Error("Impossibile trovare pnpm-workspace.yaml a partire dal server MCP.");
    }
    directory = parent;
  }
  return directory;
}

export function getWorkbookPath(): string {
  const workbook = join(getRepoRoot(), "data", "nitida.xlsx");
  if (!statSync(workbook, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`Workbook Nitida non trovato: ${workbook}. Esegui pnpm build:workbook.`);
  }
  return workbook;
}

export function getArchivioPath(): string {
  const archive = join(getRepoRoot(), "data", "archivio");
  mkdirSync(archive, { recursive: true });
  return archive;
}

export function getLibreOfficePath(): string {
  const windows = process.platform === "win32";
  const candidates = windows
    ? [
        "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
        "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
      ]
    : [];
  for (const entry of (process.env.PATH ?? "").split(delimiter)) {
    const directory = entry.replace(/^"|"$/g, "");
    if (directory) {
      candidates.push(resolve(directory, windows ? "soffice.exe" : "soffice"));
      if (!windows) candidates.push(resolve(directory, "libreoffice"));
    }
  }

  for (const candidate of candidates) {
    try {
      if (!statSync(candidate, { throwIfNoEntry: false })?.isFile()) continue;
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch (error) {
      if (!["EACCES", "EPERM", "ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) {
        throw error;
      }
    }
  }
  throw new Error("LibreOffice non trovato. Installalo da https://libreoffice.org/.");
}
