import Papa from "papaparse";
import * as XLSX from "xlsx";

export async function parseUploadFile(
  file: File
): Promise<Record<string, string>[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".csv")) {
    return parseCsv(file);
  }

  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    return parseXlsx(file);
  }

  throw new Error(`Unsupported file type: ${file.name}. Expected .csv, .xlsx, or .xls`);
}

async function parseCsv(file: File): Promise<Record<string, string>[]> {
  const text = await file.text();

  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
      complete: (results) => {
        if (results.errors.length > 0) {
          const critical = results.errors.filter((e) => e.type === "Quotes");
          if (critical.length > 0) {
            reject(new Error(`CSV parse error: ${critical[0].message}`));
            return;
          }
        }
        resolve(results.data);
      },
      error: (err: Error) => reject(err),
    });
  });
}

async function parseXlsx(file: File): Promise<Record<string, string>[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheet = workbook.SheetNames[0];

  if (!firstSheet) {
    throw new Error("XLSX file contains no sheets");
  }

  const rows = XLSX.utils.sheet_to_json<Record<string, string>>(
    workbook.Sheets[firstSheet],
    { defval: "", raw: false }
  );

  return rows;
}
