import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: NextRequest) {
  try {
    const { match_id, action, user_email } = await request.json();

    if (!match_id || !action || !user_email) {
      return NextResponse.json(
        { error: "match_id, action ('confirm' | 'reject'), and user_email are required" },
        { status: 400 }
      );
    }

    if (action !== "confirm" && action !== "reject") {
      return NextResponse.json(
        { error: "action must be 'confirm' or 'reject'" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    const { error } = await supabase
      .from("account_matches")
      .update({
        status: action === "confirm" ? "confirmed" : "rejected",
        reviewed_by: user_email,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", match_id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
