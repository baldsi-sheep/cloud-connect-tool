"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

interface MatchRow {
  id: string;
  match_score: number | null;
  match_method: string | null;
  cloud_partner: string;
  opportunity: {
    id: string;
    account_name: string;
  } | null;
  partner_account: {
    account_name: string;
  } | null;
}

export default function MatchReviewPage() {
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const supabase = createClient();

  useEffect(() => {
    fetchMatches();
  }, []);

  async function fetchMatches() {
    setLoading(true);
    const { data } = await supabase
      .from("account_matches")
      .select(
        `
        id,
        match_score,
        match_method,
        cloud_partner,
        opportunity:opportunities ( id, account_name ),
        partner_account:partner_accounts ( account_name )
      `
      )
      .eq("status", "pending_review")
      .order("match_score", { ascending: false });

    setMatches((data as any) ?? []);
    setLoading(false);
  }

  async function handleAction(id: string, action: "confirmed" | "rejected") {
    setActioningId(id);
    try {
      const response = await fetch("/api/review/matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ match_id: id, status: action }),
      });

      if (response.ok) {
        setMatches((prev) => prev.filter((m) => m.id !== id));
      }
    } finally {
      setActioningId(null);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-foreground">Fuzzy Match Review</h1>
      <p className="text-muted-foreground">
        Review pending fuzzy account matches and confirm or reject them.
      </p>

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>SFDC Account</TableHead>
              <TableHead>Partner Account</TableHead>
              <TableHead>Cloud Partner</TableHead>
              <TableHead className="text-right">Score</TableHead>
              <TableHead>Method</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  Loading...
                </TableCell>
              </TableRow>
            ) : matches.length > 0 ? (
              matches.map((match) => (
                <TableRow key={match.id}>
                  <TableCell className="font-medium">
                    {match.opportunity?.account_name ?? "—"}
                  </TableCell>
                  <TableCell className="font-medium">
                    {match.partner_account?.account_name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="uppercase">
                      {match.cloud_partner}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {match.match_score != null
                      ? `${Math.round(match.match_score * 100)}%`
                      : "—"}
                  </TableCell>
                  <TableCell className="capitalize">{match.match_method ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleAction(match.id, "confirmed")}
                        disabled={actioningId === match.id}
                      >
                        Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAction(match.id, "rejected")}
                        disabled={actioningId === match.id}
                      >
                        Reject
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  No matches pending review.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
