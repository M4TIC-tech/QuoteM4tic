import { accessSync, constants, statSync } from "node:fs";
import { delimiter, resolve } from "node:path";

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
