import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assignTier } from "@/lib/tiering";
import type { Opportunity, SkuLookup } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { batch_id } = body as { batch_id?: string };

    const supabase = createAdminClient();

    // Fetch SKU table
    const { data: skuTable, error: skuError } = await supabase
      .from("sku_lookup")
      .select("*");

    if (skuError) {
      return NextResponse.json(
        { error: "Failed to fetch SKU table", details: skuError.message },
        { status: 500 }
      );
    }

    // Fetch opportunities, optionally filtered by batch
    let query = supabase.from("opportunities").select("*");
    if (batch_id) {
      query = query.eq("upload_batch_id", batch_id);
    }

    const { data: opportunities, error: oppError } = await query;

    if (oppError) {
      return NextResponse.json(
        { error: "Failed to fetch opportunities", details: oppError.message },
        { status: 500 }
      );
    }

    if (!opportunities || opportunities.length === 0) {
      return NextResponse.json({ updated: 0, message: "No opportunities to tier" });
    }

    // Run tiering on each opportunity and update
    let updated = 0;
    for (const opp of opportunities as Opportunity[]) {
      const result = assignTier(opp, (skuTable || []) as SkuLookup[]);

      const { error: updateError } = await supabase
        .from("opportunities")
        .update({
          confidence_tier: result.tier,
          inferred_cloud_partner: result.inferred_cloud_partner,
          tier2_signals: result.signals,
        })
        .eq("id", opp.id);

      if (updateError) {
        console.error(`Failed to update opportunity ${opp.id}:`, updateError.message);
        continue;
      }
      updated++;
    }

    return NextResponse.json({ updated, total: opportunities.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
