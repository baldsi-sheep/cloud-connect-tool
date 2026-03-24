import type { Opportunity, SkuLookup, TierResult, Tier2Signals } from "./types";

const MSFT_KEYWORDS = [
  "azure",
  "microsoft",
  "teams",
  "m365",
  "copilot",
  "msft",
  "azure marketplace",
  "csp",
];

const AWS_KEYWORDS = [
  "aws",
  "amazon",
  "ec2",
  "s3",
  "govcloud",
  "aws marketplace",
  "isv accelerate",
];

function normalisePartner(raw: string): "msft" | "aws" | "both" {
  const lower = raw.toLowerCase().trim();
  if (lower.includes("microsoft") || lower.includes("msft") || lower.includes("azure")) {
    return "msft";
  }
  if (lower.includes("aws") || lower.includes("amazon")) {
    return "aws";
  }
  // Default to msft if unrecognised but populated
  return "msft";
}

export function assignTier(opp: Opportunity, skuTable: SkuLookup[]): TierResult {
  // TIER 1 — cloud_partner_sfdc field is populated
  if (opp.cloud_partner_sfdc && opp.cloud_partner_sfdc.trim() !== "") {
    return {
      tier: 1,
      inferred_cloud_partner: normalisePartner(opp.cloud_partner_sfdc),
      signals: null,
    };
  }

  const signals: Tier2Signals = {
    sku_hit: false,
    sku_partners: [],
    keywords_msft: [],
    keywords_aws: [],
  };

  // Check A — SKU lookup
  const sku = skuTable.find((s) => s.sku_code === opp.sku_code);
  if (sku) {
    if (sku.azure_marketplace || sku.cosell_eligible_msft) {
      signals.sku_hit = true;
      signals.sku_partners.push("msft");
    }
    if (sku.aws_marketplace || sku.cosell_eligible_aws) {
      signals.sku_hit = true;
      signals.sku_partners.push("aws");
    }
  }

  // Check B — Notes keyword scan
  const notes = (opp.notes || "").toLowerCase();
  signals.keywords_msft = MSFT_KEYWORDS.filter((k) => notes.includes(k));
  signals.keywords_aws = AWS_KEYWORDS.filter((k) => notes.includes(k));

  const msftScore =
    (signals.sku_partners.includes("msft") ? 2 : 0) + signals.keywords_msft.length;
  const awsScore =
    (signals.sku_partners.includes("aws") ? 2 : 0) + signals.keywords_aws.length;

  // TIER 2 — any signals found
  if (msftScore > 0 || awsScore > 0) {
    let inferred: "msft" | "aws" | "both";
    if (msftScore > 0 && awsScore > 0) inferred = "both";
    else if (msftScore > 0) inferred = "msft";
    else inferred = "aws";

    return { tier: 2, inferred_cloud_partner: inferred, signals };
  }

  // TIER 3 — no signals
  return { tier: 3, inferred_cloud_partner: null, signals };
}
