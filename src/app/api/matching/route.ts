import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runFuzzyMatching } from "@/lib/matching";
import type { Opportunity, PartnerAccount } from "@/lib/types";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { cloud_partner } = body as { cloud_partner?: "msft" | "aws" };

    const supabase = createAdminClient();

    // Fetch opportunities
    const { data: opportunities, error: oppError } = await supabase
      .from("opportunities")
      .select("*");

    if (oppError) {
      return NextResponse.json(
        { error: "Failed to fetch opportunities", details: oppError.message },
        { status: 500 }
      );
    }

    // Fetch partner accounts, optionally filtered by cloud_partner
    let paQuery = supabase.from("partner_accounts").select("*");
    if (cloud_partner) {
      paQuery = paQuery.eq("cloud_partner", cloud_partner);
    }

    const { data: partnerAccounts, error: paError } = await paQuery;

    if (paError) {
      return NextResponse.json(
        { error: "Failed to fetch partner accounts", details: paError.message },
        { status: 500 }
      );
    }

    // Fetch existing matches
    const { data: existingMatches, error: matchError } = await supabase
      .from("account_matches")
      .select("opportunity_id, partner_account_id, status");

    if (matchError) {
      return NextResponse.json(
        { error: "Failed to fetch existing matches", details: matchError.message },
        { status: 500 }
      );
    }

    if (!opportunities?.length || !partnerAccounts?.length) {
      return NextResponse.json({
        upserted: 0,
        message: "No opportunities or partner accounts to match",
      });
    }

    // Run fuzzy matching
    const results = runFuzzyMatching(
      opportunities as Opportunity[],
      partnerAccounts as PartnerAccount[],
      existingMatches || []
    );

    // Upsert results into account_matches
    let upserted = 0;
    for (const result of results) {
      const { error: upsertError } = await supabase
        .from("account_matches")
        .upsert(
          {
            opportunity_id: result.opportunity_id,
            partner_account_id: result.partner_account_id,
            cloud_partner: result.cloud_partner,
            match_score: result.match_score,
            match_method: result.match_method,
            status: result.status,
          },
          { onConflict: "opportunity_id,partner_account_id" }
        );

      if (upsertError) {
        console.error("Failed to upsert match:", upsertError.message);
        continue;
      }
      upserted++;
    }

    return NextResponse.json({
      upserted,
      total_matches: results.length,
      cloud_partner: cloud_partner || "all",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
