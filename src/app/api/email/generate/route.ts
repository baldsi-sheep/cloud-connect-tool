import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import Anthropic from "@anthropic-ai/sdk";
import type { Opportunity, PartnerAccount, SkuLookup, AeBdmMapping } from "@/lib/types";

interface GenerateRequest {
  opportunity_id: string;
  cloud_partner: "msft" | "aws";
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as GenerateRequest;
    const { opportunity_id, cloud_partner } = body;

    if (!opportunity_id || !cloud_partner) {
      return NextResponse.json(
        { error: "opportunity_id and cloud_partner are required" },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    // Fetch opportunity
    const { data: opp, error: oppError } = await supabase
      .from("opportunities")
      .select("*")
      .eq("id", opportunity_id)
      .single();

    if (oppError || !opp) {
      return NextResponse.json(
        { error: "Opportunity not found", details: oppError?.message },
        { status: 404 }
      );
    }

    const opportunity = opp as Opportunity;

    // Fetch partner account match
    const { data: matchData } = await supabase
      .from("account_matches")
      .select("*, partner_accounts(*)")
      .eq("opportunity_id", opportunity_id)
      .eq("cloud_partner", cloud_partner)
      .in("status", ["auto_confirmed", "confirmed"])
      .order("match_score", { ascending: false })
      .limit(1)
      .single();

    const partnerAccount = matchData?.partner_accounts as PartnerAccount | null;

    // Fetch BDM from ae_bdm_mapping
    const { data: bdmMapping } = await supabase
      .from("ae_bdm_mapping")
      .select("*")
      .eq("ae_email", opportunity.owner_email)
      .eq("cloud_partner", cloud_partner)
      .single();

    const bdm = bdmMapping as AeBdmMapping | null;

    // Fetch SKU lookup
    let sku: SkuLookup | null = null;
    if (opportunity.sku_code) {
      const { data: skuData } = await supabase
        .from("sku_lookup")
        .select("*")
        .eq("sku_code", opportunity.sku_code)
        .single();
      sku = skuData as SkuLookup | null;
    }

    // Use Claude to enhance positioning copy if we have a SKU
    let enhancedPositioning = sku?.positioning_copy || "";
    if (sku?.positioning_copy) {
      try {
        const anthropic = new Anthropic();
        const response = await anthropic.messages.create({
          model: "claude-sonnet-4-20250514",
          max_tokens: 300,
          messages: [
            {
              role: "user",
              content: `You are helping write a co-sell email to a cloud partner (${cloud_partner === "msft" ? "Microsoft" : "AWS"}) partner development manager. Given the following product positioning copy, rewrite it as 1-2 concise sentences tailored for the PDM audience. Keep it professional and highlight the cloud marketplace relevance.\n\nProduct: ${sku.product_name}\nOriginal copy: ${sku.positioning_copy}\n\nRespond with only the enhanced copy, no preamble.`,
            },
          ],
        });

        const textBlock = response.content.find((b) => b.type === "text");
        if (textBlock && textBlock.type === "text") {
          enhancedPositioning = textBlock.text;
        }
      } catch (err) {
        console.error("Claude API error, using original copy:", err);
        // Fall back to original positioning copy
      }
    }

    // Determine marketplace signal for subject line
    const marketplaceSignal = cloud_partner === "msft"
      ? (sku?.azure_marketplace ? "Azure Marketplace" : "Co-sell")
      : (sku?.aws_marketplace ? "AWS Marketplace" : "Co-sell");

    // Determine template: A if eb_name is populated, B otherwise
    const templateUsed = opportunity.eb_name ? "A" : "B";

    // PDM details
    const pdmName = partnerAccount?.pdm_name || "Partner Development Manager";
    const pdmEmail = partnerAccount?.pdm_email || "";

    // Build subject
    const subject = `Co-sell opportunity — ${opportunity.account_name} [${marketplaceSignal}]`;

    // Build email body
    let body_text: string;

    if (templateUsed === "A") {
      // Template A: EB contact is known
      body_text = `Hi ${pdmName},

I hope this finds you well. I'm reaching out regarding a co-sell opportunity with ${opportunity.account_name}.

We have an active opportunity "${opportunity.opportunity_name}" currently at ${opportunity.stage || "an active stage"}${opportunity.arr ? ` with an ARR of $${opportunity.arr.toLocaleString()}` : ""}. Our economic buyer, ${opportunity.eb_name}${opportunity.eb_title ? ` (${opportunity.eb_title})` : ""}, is engaged and we believe there's a strong opportunity for collaboration.

${enhancedPositioning ? `Product context: ${enhancedPositioning}\n` : ""}${sku ? `${cloud_partner === "msft" && sku.azure_marketplace_url ? `Azure Marketplace listing: ${sku.azure_marketplace_url}\n` : ""}${cloud_partner === "aws" && sku.aws_marketplace_url ? `AWS Marketplace listing: ${sku.aws_marketplace_url}\n` : ""}` : ""}
I'd love to set up a brief call to discuss how we can partner on this deal. Would you have time this week?

Best regards,
${opportunity.owner_name || opportunity.owner_email}`;
    } else {
      // Template B: No EB contact, champion-based or generic
      body_text = `Hi ${pdmName},

I hope this finds you well. I'm reaching out regarding a co-sell opportunity with ${opportunity.account_name}.

We have an active opportunity "${opportunity.opportunity_name}" currently at ${opportunity.stage || "an active stage"}${opportunity.arr ? ` with an ARR of $${opportunity.arr.toLocaleString()}` : ""}.${opportunity.champion_name ? ` Our champion, ${opportunity.champion_name}${opportunity.champion_title ? ` (${opportunity.champion_title})` : ""}, is actively engaged.` : ""}

${enhancedPositioning ? `Product context: ${enhancedPositioning}\n` : ""}${sku ? `${cloud_partner === "msft" && sku.azure_marketplace_url ? `Azure Marketplace listing: ${sku.azure_marketplace_url}\n` : ""}${cloud_partner === "aws" && sku.aws_marketplace_url ? `AWS Marketplace listing: ${sku.aws_marketplace_url}\n` : ""}` : ""}
I'd appreciate the chance to explore how we can collaborate on this account. Could we find time for a quick chat?

Best regards,
${opportunity.owner_name || opportunity.owner_email}`;
    }

    // Build CC list
    const ccParts: { name: string | null; email: string }[] = [];
    if (bdm) {
      ccParts.push({ name: bdm.bdm_name, email: bdm.bdm_email });
    }

    const draft = {
      opportunity_id,
      ae_email: opportunity.owner_email,
      to_email: pdmEmail,
      to_name: pdmName,
      cc_email: ccParts.map((c) => c.email).join(", ") || null,
      cc_name: ccParts.map((c) => c.name).join(", ") || null,
      subject,
      body: body_text,
      template_used: templateUsed as "A" | "B",
      confidence_tier: opportunity.confidence_tier,
      cloud_partner,
    };

    return NextResponse.json({ draft });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
