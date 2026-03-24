import Fuse from "fuse.js";
import type { Opportunity, PartnerAccount } from "./types";

const SUFFIXES_RE = /\b(ltd|inc|corp|llc|gmbh|plc|co)\b\.?/gi;

function normaliseAccountName(name: string): string {
  return name.toLowerCase().trim().replace(SUFFIXES_RE, "").replace(/\s+/g, " ").trim();
}

export interface MatchResult {
  opportunity_id: string;
  partner_account_id: string;
  cloud_partner: "msft" | "aws";
  match_score: number;
  match_method: "exact" | "domain" | "fuzzy";
  status: "auto_confirmed" | "pending_review";
}

interface ExistingMatch {
  opportunity_id: string;
  partner_account_id: string;
  status: string;
}

export function runFuzzyMatching(
  opportunities: Opportunity[],
  partnerAccounts: PartnerAccount[],
  existingMatches: ExistingMatch[]
): MatchResult[] {
  const results: MatchResult[] = [];

  // Build a set of already-confirmed/rejected pairs to skip
  const settled = new Set(
    existingMatches
      .filter((m) => m.status === "confirmed" || m.status === "rejected")
      .map((m) => `${m.opportunity_id}::${m.partner_account_id}`)
  );

  // Normalise opportunity names for matching
  const normOpps = opportunities.map((opp) => ({
    ...opp,
    normalised_name: normaliseAccountName(opp.account_name),
  }));

  // Set up Fuse.js for fuzzy matching
  const fuse = new Fuse(normOpps, {
    keys: ["normalised_name"],
    threshold: 0.3, // lower = stricter
    includeScore: true,
    isCaseSensitive: false,
  });

  for (const pa of partnerAccounts) {
    const normPartnerName = normaliseAccountName(pa.account_name);

    for (const opp of normOpps) {
      const pairKey = `${opp.id}::${pa.id}`;
      if (settled.has(pairKey)) continue;

      // 1. Exact match on normalised name
      if (opp.normalised_name === normPartnerName) {
        results.push({
          opportunity_id: opp.id,
          partner_account_id: pa.id,
          cloud_partner: pa.cloud_partner,
          match_score: 100,
          match_method: "exact",
          status: "auto_confirmed",
        });
        continue;
      }

      // 2. Domain match if both have domain info
      if (pa.domain && opp.account_name) {
        const oppDomain = opp.account_name.toLowerCase().replace(/\s+/g, "");
        const paDomain = pa.domain.toLowerCase().replace(/\s+/g, "");
        if (oppDomain.includes(paDomain) || paDomain.includes(oppDomain)) {
          results.push({
            opportunity_id: opp.id,
            partner_account_id: pa.id,
            cloud_partner: pa.cloud_partner,
            match_score: 100,
            match_method: "domain",
            status: "auto_confirmed",
          });
          continue;
        }
      }
    }

    // 3. Fuse.js fuzzy match for this partner account
    const fuseResults = fuse.search(normPartnerName);
    for (const result of fuseResults) {
      const opp = result.item;
      const pairKey = `${opp.id}::${pa.id}`;
      if (settled.has(pairKey)) continue;
      // Skip if we already have an exact/domain match for this pair
      if (results.some((r) => r.opportunity_id === opp.id && r.partner_account_id === pa.id))
        continue;

      // Fuse score is 0 (perfect) to 1 (worst) — convert to 0-100
      const score = Math.round((1 - (result.score ?? 1)) * 100);

      if (score >= 90) {
        results.push({
          opportunity_id: opp.id,
          partner_account_id: pa.id,
          cloud_partner: pa.cloud_partner,
          match_score: score,
          match_method: "fuzzy",
          status: "auto_confirmed",
        });
      } else if (score >= 70) {
        results.push({
          opportunity_id: opp.id,
          partner_account_id: pa.id,
          cloud_partner: pa.cloud_partner,
          match_score: score,
          match_method: "fuzzy",
          status: "pending_review",
        });
      }
      // score < 70 → skip
    }
  }

  return results;
}
