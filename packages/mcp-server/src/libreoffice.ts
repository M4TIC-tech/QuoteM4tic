import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, open, rename, rm, stat, unlink } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { getLibreOfficePath } from "./libreoffice-locator.js";

const timeoutMs = 30_000;

function convertWorkbook(file: string, output: string): Promise<void> {
  const soffice = getLibreOfficePath();
  // Il launcher .com di Windows attende la conversione e inoltra stdout e stderr.
  const consoleLauncher = join(dirname(soffice), "soffice.com");
  const windows = process.platform === "win32";
  const executable = windows && existsSync(consoleLauncher) ? consoleLauncher : soffice;
  const profile = pathToFileURL(join(output, "profile")).href;
  const child = spawn(executable, [
    `-env:UserInstallation=${profile}`,
    "--headless",
    "--convert-to", "xlsx:Calc MS Excel 2007 XML",
    "--outdir", output,
    file,
  ], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });

  return new Promise((resolve, reject) => {
    let stderr = "";
    let timedOut = false;
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (windows && child.pid !== undefined) {
        execFile("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, timeout: 3000 }, (error) => {
          if (error) child.kill("SIGKILL");
        });
      } else {
        child.kill("SIGKILL");
      }
    }, timeoutMs);

    child.once("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`Avvio di LibreOffice fallito per ${file}: ${error.message}`, { cause: error }));
    });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`Timeout di LibreOffice (30 s) per la sessione ${file}`));
      } else if (code !== 0) {
        reject(new Error(`LibreOffice non ha ricalcolato ${file} (uscita ${code ?? signal}): ${stderr.trim() || "stderr vuoto"}`));
      } else {
        resolve();
      }
    });
  });
}

export async function recalcWorkbook(filePath: string): Promise<void> {
  const file = resolve(filePath);
  const lockPath = `${file}.lock`;
  const lock = await open(lockPath, "wx").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "EEXIST") {
      throw new Error(`Ricalcolo già in corso per la sessione ${file}`, { cause: error });
    }
    throw error;
  });

  let output: string | undefined;
  try {
    output = await mkdtemp(join(dirname(file), ".recalc-"));
    // ExcelJS scrive gli input senza ricalcolare le formule. La conversione in un
    // profilo Calc isolato salva i risultati aggiornati che ExcelJS può rileggere.
    await convertWorkbook(file, output);
    const recalculated = join(output, basename(file));
    const result = await stat(recalculated, { throwIfNoEntry: false });
    if (!result?.isFile() || result.size === 0) {
      throw new Error(`LibreOffice non ha prodotto un workbook ricalcolato per la sessione ${file}`);
    }
    await rename(recalculated, file);
  } finally {
    try {
      if (output) await rm(output, { recursive: true, force: true, maxRetries: 3 });
    } finally {
      try {
        await lock.close();
      } finally {
        await unlink(lockPath);
      }
    }
  }
}
