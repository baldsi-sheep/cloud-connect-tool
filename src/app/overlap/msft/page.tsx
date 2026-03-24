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

export default async function MsftOverlapPage() {
  const supabase = await createServerClient();

  const { data: matches } = await supabase
    .from("account_matches")
    .select(
      `
      id,
      match_score,
      match_method,
      cloud_partner,
      status,
      opportunity:opportunities (
        id,
        account_name,
        opportunity_name,
        stage,
        arr,
        confidence_tier
      ),
      partner_account:partner_accounts (
        pdm_name,
        pdm_email
      )
    `
    )
    .eq("cloud_partner", "msft")
    .in("status", ["auto_confirmed", "confirmed"])
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-foreground">MSFT Overlap Report</h1>
      <p className="text-muted-foreground">
        Opportunities with confirmed Microsoft partner account matches.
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
              <TableHead>PDM Name</TableHead>
              <TableHead>PDM Email</TableHead>
              <TableHead className="text-right">Match Score</TableHead>
              <TableHead>Match Method</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {matches && matches.length > 0 ? (
              matches.map((match: any) => (
                <TableRow key={match.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/accounts/${match.opportunity?.id}`}
                      className="text-primary hover:underline"
                    >
                      {match.opportunity?.account_name ?? "—"}
                    </Link>
                  </TableCell>
                  <TableCell>{match.opportunity?.opportunity_name ?? "—"}</TableCell>
                  <TableCell>{match.opportunity?.stage ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {match.opportunity?.arr != null
                      ? `$${match.opportunity.arr.toLocaleString()}`
                      : "—"}
                  </TableCell>
                  <TableCell>
                    <TierBadge tier={match.opportunity?.confidence_tier ?? null} />
                  </TableCell>
                  <TableCell>{match.partner_account?.pdm_name ?? "—"}</TableCell>
                  <TableCell>{match.partner_account?.pdm_email ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {match.match_score != null
                      ? `${Math.round(match.match_score * 100)}%`
                      : "—"}
                  </TableCell>
                  <TableCell className="capitalize">{match.match_method ?? "—"}</TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                  No MSFT overlap matches found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
