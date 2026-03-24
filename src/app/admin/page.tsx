"use client";

import { useState, useCallback } from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { FileType, ColumnMapping } from "@/lib/types";

interface UploadSection {
  fileType: FileType;
  label: string;
  description: string;
  requiredFields: string[];
  optionalFields: string[];
}

const UPLOAD_SECTIONS: UploadSection[] = [
  {
    fileType: "sfdc_export",
    label: "SFDC Export",
    description: "Salesforce opportunity export. Triggers tiering and fuzzy matching after upload.",
    requiredFields: ["account_name", "opportunity_name", "owner_email"],
    optionalFields: [
      "stage", "arr", "close_date", "owner_name", "cloud_partner_sfdc",
      "sku_code", "eb_name", "eb_title", "eb_email", "champion_name",
      "champion_title", "champion_email", "notes",
    ],
  },
  {
    fileType: "msft_partner_list",
    label: "MSFT Partner List",
    description: "Microsoft managed account list. PDM email aliases auto-appended with @microsoft.com.",
    requiredFields: ["account_name"],
    optionalFields: ["pdm_name", "pdm_email_raw", "domain"],
  },
  {
    fileType: "aws_partner_list",
    label: "AWS Partner List",
    description: "AWS managed account list. PDM email used as-is (full email expected).",
    requiredFields: ["account_name"],
    optionalFields: ["pdm_name", "pdm_email_raw", "domain"],
  },
  {
    fileType: "sku_table",
    label: "SKU Table",
    description: "Product SKU database with marketplace and co-sell eligibility flags.",
    requiredFields: ["sku_code", "product_name"],
    optionalFields: [
      "azure_marketplace", "azure_marketplace_url", "aws_marketplace",
      "aws_marketplace_url", "cosell_eligible_msft", "cosell_eligible_aws",
      "positioning_copy",
    ],
  },
  {
    fileType: "ae_bdm_mapping",
    label: "AE-BDM Mapping",
    description: "Account Executive to BDM mapping. Upserts on (ae_email, cloud_partner).",
    requiredFields: ["ae_email", "cloud_partner", "bdm_name", "bdm_email"],
    optionalFields: ["ae_name"],
  },
];

type UploadState = "idle" | "mapping" | "uploading" | "success" | "error";

interface SectionState {
  state: UploadState;
  file: File | null;
  fileHeaders: string[];
  columnMapping: ColumnMapping;
  rowCount: number;
  previewRows: Record<string, string>[];
  result: { batch_id?: string; row_count?: number; error?: string } | null;
}

function createInitialSectionState(): SectionState {
  return {
    state: "idle",
    file: null,
    fileHeaders: [],
    columnMapping: {},
    rowCount: 0,
    previewRows: [],
    result: null,
  };
}

function parseClientFile(file: File): Promise<Record<string, string>[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith(".csv")) {
    return new Promise((resolve, reject) => {
      file.text().then((text) => {
        Papa.parse<Record<string, string>>(text, {
          header: true,
          skipEmptyLines: true,
          transformHeader: (h: string) => h.trim(),
          complete: (results) => resolve(results.data),
          error: (err: Error) => reject(err),
        });
      });
    });
  }

  if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    return file.arrayBuffer().then((buffer) => {
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) throw new Error("No sheets found");
      return XLSX.utils.sheet_to_json<Record<string, string>>(
        workbook.Sheets[firstSheet],
        { defval: "", raw: false }
      );
    });
  }

  throw new Error("Unsupported file type. Use .csv, .xlsx, or .xls");
}

function UploadSectionCard({ section }: { section: UploadSection }) {
  const [sectionState, setSectionState] = useState<SectionState>(createInitialSectionState());
  const allFields = [...section.requiredFields, ...section.optionalFields];

  const handleFileSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      try {
        const rows = await parseClientFile(file);
        if (rows.length === 0) {
          setSectionState((prev) => ({
            ...prev,
            state: "error",
            result: { error: "File contains no data rows" },
          }));
          return;
        }

        const headers = Object.keys(rows[0]);
        // Auto-map: if header matches expected field name exactly, pre-fill
        const autoMapping: ColumnMapping = {};
        for (const field of allFields) {
          const match = headers.find(
            (h) => h.toLowerCase().replace(/\s+/g, "_") === field
          );
          if (match) autoMapping[field] = match;
        }

        setSectionState({
          state: "mapping",
          file,
          fileHeaders: headers,
          columnMapping: autoMapping,
          rowCount: rows.length,
          previewRows: rows.slice(0, 3),
          result: null,
        });
      } catch (err) {
        setSectionState((prev) => ({
          ...prev,
          state: "error",
          result: { error: err instanceof Error ? err.message : "Parse error" },
        }));
      }
    },
    [allFields]
  );

  const handleMappingChange = (field: string, column: string) => {
    setSectionState((prev) => ({
      ...prev,
      columnMapping: { ...prev.columnMapping, [field]: column || undefined! },
    }));
  };

  const handleUpload = async () => {
    if (!sectionState.file) return;

    // Validate required fields are mapped
    const missingRequired = section.requiredFields.filter(
      (f) => !sectionState.columnMapping[f]
    );
    if (missingRequired.length > 0) {
      setSectionState((prev) => ({
        ...prev,
        state: "error",
        result: { error: `Missing required mappings: ${missingRequired.join(", ")}` },
      }));
      return;
    }

    setSectionState((prev) => ({ ...prev, state: "uploading" }));

    // Filter out empty mappings
    const cleanMapping: ColumnMapping = {};
    for (const [k, v] of Object.entries(sectionState.columnMapping)) {
      if (v) cleanMapping[k] = v;
    }

    const formData = new FormData();
    formData.append("file", sectionState.file);
    formData.append("file_type", section.fileType);
    formData.append("column_mapping", JSON.stringify(cleanMapping));

    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();

      if (!res.ok) {
        setSectionState((prev) => ({
          ...prev,
          state: "error",
          result: { error: data.error || "Upload failed" },
        }));
      } else {
        setSectionState((prev) => ({
          ...prev,
          state: "success",
          result: { batch_id: data.batch_id, row_count: data.row_count },
        }));
      }
    } catch (err) {
      setSectionState((prev) => ({
        ...prev,
        state: "error",
        result: { error: err instanceof Error ? err.message : "Network error" },
      }));
    }
  };

  const handleReset = () => {
    setSectionState(createInitialSectionState());
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>{section.label}</span>
          {sectionState.state === "success" && (
            <Badge className="bg-green-100 text-green-800">Uploaded</Badge>
          )}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{section.description}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* File picker */}
        {sectionState.state === "idle" && (
          <div>
            <Label htmlFor={`file-${section.fileType}`}>Select file (CSV or XLSX)</Label>
            <input
              id={`file-${section.fileType}`}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileSelect}
              className="mt-1 block w-full text-sm text-muted-foreground file:mr-4 file:rounded-md file:border-0 file:bg-primary file:px-4 file:py-2 file:text-sm file:font-medium file:text-primary-foreground hover:file:bg-primary/90"
            />
          </div>
        )}

        {/* Column mapping */}
        {sectionState.state === "mapping" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">
                {sectionState.rowCount} rows detected in{" "}
                <span className="font-mono">{sectionState.file?.name}</span>
              </p>
              <Button variant="ghost" size="sm" onClick={handleReset}>
                Cancel
              </Button>
            </div>

            <div className="space-y-3">
              <p className="text-sm font-medium">Map columns to fields:</p>
              {allFields.map((field) => {
                const isRequired = section.requiredFields.includes(field);
                return (
                  <div key={field} className="flex items-center gap-3">
                    <Label className="w-48 text-sm">
                      {field}
                      {isRequired && <span className="ml-1 text-red-500">*</span>}
                    </Label>
                    <Select
                      value={sectionState.columnMapping[field] || ""}
                      onChange={(e) => handleMappingChange(field, e.target.value)}
                      className="flex-1"
                    >
                      <option value="">-- skip --</option>
                      {sectionState.fileHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </Select>
                  </div>
                );
              })}
            </div>

            {/* Preview */}
            {sectionState.previewRows.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium">Preview (first 3 rows):</p>
                <div className="overflow-x-auto rounded border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {sectionState.fileHeaders.slice(0, 6).map((h) => (
                          <TableHead key={h} className="text-xs">
                            {h}
                          </TableHead>
                        ))}
                        {sectionState.fileHeaders.length > 6 && (
                          <TableHead className="text-xs">...</TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sectionState.previewRows.map((row, i) => (
                        <TableRow key={i}>
                          {sectionState.fileHeaders.slice(0, 6).map((h) => (
                            <TableCell key={h} className="text-xs">
                              {row[h]?.substring(0, 40) || ""}
                            </TableCell>
                          ))}
                          {sectionState.fileHeaders.length > 6 && (
                            <TableCell className="text-xs">...</TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}

            <Button onClick={handleUpload} className="w-full">
              Confirm Upload ({sectionState.rowCount} rows)
            </Button>
          </div>
        )}

        {/* Uploading */}
        {sectionState.state === "uploading" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            Uploading and processing...
          </div>
        )}

        {/* Success */}
        {sectionState.state === "success" && sectionState.result && (
          <div className="space-y-2">
            <div className="rounded-md bg-green-50 p-3 text-sm text-green-800">
              Successfully uploaded {sectionState.result.row_count} rows.
            </div>
            <Button variant="outline" size="sm" onClick={handleReset}>
              Upload another file
            </Button>
          </div>
        )}

        {/* Error */}
        {sectionState.state === "error" && sectionState.result && (
          <div className="space-y-2">
            <div className="rounded-md bg-red-50 p-3 text-sm text-red-800">
              {sectionState.result.error}
            </div>
            <Button variant="outline" size="sm" onClick={handleReset}>
              Try again
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function AdminPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Admin Panel</h1>
        <p className="mt-1 text-muted-foreground">
          Upload and manage data files. Each upload creates a batch record for audit tracking.
        </p>
      </div>

      <div className="space-y-6">
        {UPLOAD_SECTIONS.map((section) => (
          <UploadSectionCard key={section.fileType} section={section} />
        ))}
      </div>
    </div>
  );
}
