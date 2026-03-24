import { createServerClient } from "@/lib/supabase/server";
import { TierBadge } from "@/components/tier-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import Link from "next/link";

export default async function DualOverlapPage() {
  const supabase = await createServerClient();

  // Get MSFT confirmed matches
  const { data: msftMatches } = await supabase
    .from("account_matches")
    .select("opportunity_id")
    .eq("cloud_partner", "msft")
    .in("status", ["auto_confirmed", "confirmed"]);

  // Get AWS confirmed matches
  const { data: awsMatches } = await supabase
    .from("account_matches")
    .select("opportunity_id")
    .eq("cloud_partner", "aws")
    .in("status", ["auto_confirmed", "confirmed"]);

  const msftOppIds = new Set((msftMatches ?? []).map((m: { opportunity_id: string }) => m.opportunity_id));
  const dualOppIds = (awsMatches ?? [])
    .map((m: { opportunity_id: string }) => m.opportunity_id)
    .filter((id: string) => msftOppIds.has(id));

  let opportunities: any[] = [];

  if (dualOppIds.length > 0) {
    const { data } = await supabase
      .from("opportunities")
      .select("id, account_name, opportunity_name, stage, arr, confidence_tier, owner_name, owner_email")
      .in("id", dualOppIds)
      .order("account_name");

    opportunities = data ?? [];
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-foreground">Dual Overlap Report</h1>
      <p className="text-muted-foreground">
        Accounts that appear on both Microsoft and AWS partner overlap lists.
      </p>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Account Name</TableHead>
              <TableHead>Opportunity</TableHead>
              <TableHead>Stage</TableHead>
              <TableHead className="text-right">ARR</TableHead>
              <TableHead>Tier</TableHead>
              <TableHead>Owner</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {opportunities.length > 0 ? (
              opportunities.map((opp) => (
                <TableRow key={opp.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/accounts/${opp.id}`}
                      className="text-primary hover:underline"
                    >
                      {opp.account_name}
                    </Link>
                  </TableCell>
                  <TableCell>{opp.opportunity_name ?? "—"}</TableCell>
                  <TableCell>{opp.stage ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {opp.arr != null ? `$${opp.arr.toLocaleString()}` : "—"}
                  </TableCell>
                  <TableCell>
                    <TierBadge tier={opp.confidence_tier} />
                  </TableCell>
                  <TableCell>{opp.owner_name ?? opp.owner_email}</TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  No dual overlap accounts found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
