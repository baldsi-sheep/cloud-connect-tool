import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { google } from "googleapis";

interface SendGmailRequest {
  draft: {
    opportunity_id: string;
    ae_email: string;
    to_email: string;
    to_name: string | null;
    cc_email: string | null;
    cc_name: string | null;
    subject: string;
    body: string;
    template_used: "A" | "B";
    confidence_tier: number | null;
    cloud_partner: "msft" | "aws";
  };
  access_token: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as SendGmailRequest;
    const { draft, access_token } = body;

    if (!draft || !access_token) {
      return NextResponse.json(
        { error: "draft and access_token are required" },
        { status: 400 }
      );
    }

    // Build the RFC 2822 email message
    const toHeader = draft.to_name
      ? `${draft.to_name} <${draft.to_email}>`
      : draft.to_email;

    const headers = [
      `To: ${toHeader}`,
      `From: ${draft.ae_email}`,
      `Subject: ${draft.subject}`,
      "Content-Type: text/plain; charset=utf-8",
    ];

    if (draft.cc_email) {
      headers.push(`Cc: ${draft.cc_email}`);
    }

    const rawMessage = [...headers, "", draft.body].join("\r\n");

    // Base64url encode the message
    const encodedMessage = Buffer.from(rawMessage)
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    // Create Gmail OAuth2 client
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token });

    const gmail = google.gmail({ version: "v1", auth });

    // Create Gmail draft
    const gmailResponse = await gmail.users.drafts.create({
      userId: "me",
      requestBody: {
        message: {
          raw: encodedMessage,
        },
      },
    });

    const gmailMessageId = gmailResponse.data.id || null;

    // Log to email_activity
    const supabase = createAdminClient();
    const { error: logError } = await supabase.from("email_activity").insert({
      opportunity_id: draft.opportunity_id,
      ae_email: draft.ae_email,
      to_email: draft.to_email,
      to_name: draft.to_name,
      cc_email: draft.cc_email,
      cc_name: draft.cc_name,
      subject: draft.subject,
      body: draft.body,
      template_used: draft.template_used,
      send_mode: "gmail_oauth",
      confidence_tier: draft.confidence_tier,
      cloud_partner: draft.cloud_partner,
      gmail_message_id: gmailMessageId,
    });

    if (logError) {
      console.error("Failed to log email activity:", logError.message);
    }

    return NextResponse.json({
      success: true,
      gmail_draft_id: gmailMessageId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
