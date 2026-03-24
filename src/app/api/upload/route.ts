import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseUploadFile } from "@/lib/file-parser";
import type { FileType, ColumnMapping } from "@/lib/types";

const VALID_FILE_TYPES: FileType[] = [
  "sfdc_export",
  "msft_partner_list",
  "aws_partner_list",
  "sku_table",
  "ae_bdm_mapping",
];

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const fileType = formData.get("file_type") as FileType | null;
    const columnMappingRaw = formData.get("column_mapping") as string | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (!fileType || !VALID_FILE_TYPES.includes(fileType)) {
      return NextResponse.json(
        { error: `Invalid file_type. Must be one of: ${VALID_FILE_TYPES.join(", ")}` },
        { status: 400 }
      );
    }
    if (!columnMappingRaw) {
      return NextResponse.json({ error: "column_mapping is required" }, { status: 400 });
    }

    let columnMapping: ColumnMapping;
    try {
      columnMapping = JSON.parse(columnMappingRaw);
    } catch {
      return NextResponse.json({ error: "column_mapping must be valid JSON" }, { status: 400 });
    }

    // Parse file
    const rows = await parseUploadFile(file);
    if (rows.length === 0) {
      return NextResponse.json({ error: "File contains no data rows" }, { status: 400 });
    }

    const supabase = createAdminClient();

    // Create upload_batch record
    const { data: batch, error: batchError } = await supabase
      .from("upload_batches")
      .insert({
        file_type: fileType,
        filename: file.name,
        row_count: rows.length,
      })
      .select()
      .single();

    if (batchError || !batch) {
      return NextResponse.json(
        { error: "Failed to create upload batch", details: batchError?.message },
        { status: 500 }
      );
    }

    // Map columns: transform each row from user column names to expected field names
    const mappedRows = rows.map((row) => {
      const mapped: Record<string, string> = {};
      for (const [expectedField, userColumn] of Object.entries(columnMapping)) {
        mapped[expectedField] = row[userColumn] ?? "";
      }
      return mapped;
    });

    // Insert rows based on file_type
    switch (fileType) {
      case "sfdc_export":
        await insertSfdcRows(supabase, mappedRows, batch.id);
        break;
      case "msft_partner_list":
        await insertPartnerRows(supabase, mappedRows, batch.id, "msft");
        break;
      case "aws_partner_list":
        await insertPartnerRows(supabase, mappedRows, batch.id, "aws");
        break;
      case "sku_table":
        await insertSkuRows(supabase, mappedRows, batch.id);
        break;
      case "ae_bdm_mapping":
        await insertAeBdmRows(supabase, mappedRows);
        break;
    }

    // Post-upload processing
    if (fileType === "sfdc_export") {
      // Run tiering, then matching
      await fetch(new URL("/api/tiering", request.url), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch_id: batch.id }),
      });
      await fetch(new URL("/api/matching", request.url), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
    }

    if (fileType === "msft_partner_list" || fileType === "aws_partner_list") {
      const cloud = fileType === "msft_partner_list" ? "msft" : "aws";
      await fetch(new URL("/api/matching", request.url), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cloud_partner: cloud }),
      });
    }

    return NextResponse.json({
      batch_id: batch.id,
      file_type: fileType,
      filename: file.name,
      row_count: rows.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function insertSfdcRows(supabase: any, rows: Record<string, string>[], batchId: string) {
  const records = rows.map((r) => ({
    account_name: r.account_name || "",
    opportunity_name: r.opportunity_name || "",
    stage: r.stage || null,
    arr: r.arr ? parseFloat(r.arr) : null,
    close_date: r.close_date || null,
    owner_email: r.owner_email || "",
    owner_name: r.owner_name || null,
    cloud_partner_sfdc: r.cloud_partner_sfdc || null,
    sku_code: r.sku_code || null,
    eb_name: r.eb_name || null,
    eb_title: r.eb_title || null,
    eb_email: r.eb_email || null,
    champion_name: r.champion_name || null,
    champion_title: r.champion_title || null,
    champion_email: r.champion_email || null,
    notes: r.notes || null,
    upload_batch_id: batchId,
  }));

  const { error } = await supabase.from("opportunities").insert(records);
  if (error) throw new Error(`Failed to insert opportunities: ${error.message}`);
}

async function insertPartnerRows(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  rows: Record<string, string>[],
  batchId: string,
  cloudPartner: "msft" | "aws"
) {
  const records = rows.map((r) => {
    const rawEmail = (r.pdm_email_raw || "").trim().toLowerCase();
    let pdmEmail: string | null = null;

    if (rawEmail) {
      if (cloudPartner === "msft") {
        pdmEmail = rawEmail.includes("@") ? rawEmail : `${rawEmail}@microsoft.com`;
      } else {
        pdmEmail = rawEmail;
      }
    }

    return {
      cloud_partner: cloudPartner,
      account_name: r.account_name || "",
      pdm_name: r.pdm_name || null,
      pdm_email_raw: r.pdm_email_raw || null,
      pdm_email: pdmEmail,
      domain: r.domain || null,
      upload_batch_id: batchId,
    };
  });

  const { error } = await supabase.from("partner_accounts").insert(records);
  if (error) throw new Error(`Failed to insert partner accounts: ${error.message}`);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function insertSkuRows(supabase: any, rows: Record<string, string>[], batchId: string) {
  // Validate no conflicts with existing sku_codes
  const newSkuCodes = rows.map((r) => r.sku_code).filter(Boolean);
  if (newSkuCodes.length > 0) {
    const { data: existing } = await supabase
      .from("sku_lookup")
      .select("sku_code")
      .in("sku_code", newSkuCodes);

    if (existing && existing.length > 0) {
      const conflicts = existing.map((e: { sku_code: string }) => e.sku_code);
      throw new Error(`SKU code conflicts with existing entries: ${conflicts.join(", ")}`);
    }
  }

  const toBool = (v: string) => {
    const lower = (v || "").toLowerCase().trim();
    return lower === "true" || lower === "yes" || lower === "1";
  };

  const records = rows.map((r) => ({
    sku_code: r.sku_code || "",
    product_name: r.product_name || "",
    azure_marketplace: toBool(r.azure_marketplace),
    azure_marketplace_url: r.azure_marketplace_url || null,
    aws_marketplace: toBool(r.aws_marketplace),
    aws_marketplace_url: r.aws_marketplace_url || null,
    cosell_eligible_msft: toBool(r.cosell_eligible_msft),
    cosell_eligible_aws: toBool(r.cosell_eligible_aws),
    positioning_copy: r.positioning_copy || null,
  }));

  const { error } = await supabase.from("sku_lookup").insert(records);
  if (error) throw new Error(`Failed to insert SKU rows: ${error.message}`);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function insertAeBdmRows(supabase: any, rows: Record<string, string>[]) {
  for (const r of rows) {
    const aeEmail = (r.ae_email || "").trim().toLowerCase();
    const cloudPartner = r.cloud_partner as "msft" | "aws";

    if (!aeEmail || !cloudPartner) continue;

    const { error } = await supabase
      .from("ae_bdm_mapping")
      .upsert(
        {
          ae_email: aeEmail,
          ae_name: r.ae_name || null,
          cloud_partner: cloudPartner,
          bdm_name: r.bdm_name || "",
          bdm_email: r.bdm_email || "",
        },
        { onConflict: "ae_email,cloud_partner" }
      );

    if (error) throw new Error(`Failed to upsert AE-BDM mapping: ${error.message}`);
  }
}
