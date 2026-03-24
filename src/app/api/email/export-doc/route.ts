import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { google } from "googleapis";

interface ExportDocRequest {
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
    const body = (await request.json()) as ExportDocRequest;
    const { draft, access_token } = body;

    if (!draft || !access_token) {
      return NextResponse.json(
        { error: "draft and access_token are required" },
        { status: 400 }
      );
    }

    // Create OAuth2 client
    const auth = new google.auth.OAuth2();
    auth.setCredentials({ access_token });

    const drive = google.drive({ version: "v3", auth });

    // Build formatted document content
    const docContent = [
      `Subject: ${draft.subject}`,
      `To: ${draft.to_name ? `${draft.to_name} <${draft.to_email}>` : draft.to_email}`,
      draft.cc_email ? `CC: ${draft.cc_email}` : null,
      `From: ${draft.ae_email}`,
      "",
      "---",
      "",
      draft.body,
    ]
      .filter((line) => line !== null)
      .join("\n");

    // Create Google Doc via Drive API
    const docResponse = await drive.files.create({
      requestBody: {
        name: `Email Draft — ${draft.subject}`,
        mimeType: "application/vnd.google-apps.document",
      },
      media: {
        mimeType: "text/plain",
        body: docContent,
      },
    });

    const fileId = docResponse.data.id;
    const docUrl = fileId ? `https://docs.google.com/document/d/${fileId}/edit` : null;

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
      send_mode: "google_doc",
      confidence_tier: draft.confidence_tier,
      cloud_partner: draft.cloud_partner,
      google_doc_url: docUrl,
    });

    if (logError) {
      console.error("Failed to log email activity:", logError.message);
    }

    return NextResponse.json({
      success: true,
      google_doc_url: docUrl,
      file_id: fileId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
