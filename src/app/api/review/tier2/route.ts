import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: NextRequest) {
  try {
    const { opportunity_id, confirmed, user_email } = await request.json();

    if (!opportunity_id || typeof confirmed !== "boolean" || !user_email) {
      return NextResponse.json(
        { error: "opportunity_id, confirmed (boolean), and user_email are required" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    if (confirmed) {
      const { error } = await supabase
        .from("opportunities")
        .update({
          ae_confirmed: true,
          ae_confirmed_at: new Date().toISOString(),
          ae_confirmed_by: user_email,
        })
        .eq("id", opportunity_id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    } else {
      // Rejecting — clear the inferred partner and set tier to 3
      const { error } = await supabase
        .from("opportunities")
        .update({
          confidence_tier: 3,
          inferred_cloud_partner: null,
          ae_confirmed: false,
          ae_confirmed_at: new Date().toISOString(),
          ae_confirmed_by: user_email,
        })
        .eq("id", opportunity_id);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
