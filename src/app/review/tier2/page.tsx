"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { TierBadge } from "@/components/tier-badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Opportunity } from "@/lib/types";
import Link from "next/link";

export default function Tier2ReviewPage() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [actioningId, setActioningId] = useState<string | null>(null);
  const supabase = createClient();

  useEffect(() => {
    fetchOpportunities();
  }, []);

  async function fetchOpportunities() {
    setLoading(true);
    const { data } = await supabase
      .from("opportunities")
      .select("*")
      .eq("confidence_tier", 2)
      .eq("ae_confirmed", false)
      .order("arr", { ascending: false });

    setOpportunities(data ?? []);
    setLoading(false);
  }

  async function handleAction(id: string, confirmed: boolean) {
    setActioningId(id);
    try {
      const response = await fetch("/api/review/tier2", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunity_id: id, confirmed }),
      });

      if (response.ok) {
        setOpportunities((prev) => prev.filter((opp) => opp.id !== id));
      }
    } finally {
      setActioningId(null);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold text-foreground">Tier 2 Confirmation Queue</h1>
      <p className="text-muted-foreground">
        Review and confirm or reject Tier 2 opportunities that need AE validation.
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
              <TableHead>Signals</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  Loading...
                </TableCell>
              </TableRow>
            ) : opportunities.length > 0 ? (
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
                  <TableCell>{opp.opportunity_name}</TableCell>
                  <TableCell>{opp.stage ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {opp.arr != null ? `$${opp.arr.toLocaleString()}` : "—"}
                  </TableCell>
                  <TableCell>
                    <TierBadge tier={2} />
                  </TableCell>
                  <TableCell className="max-w-xs text-xs text-muted-foreground">
                    {opp.tier2_signals?.sku_hit && "SKU match"}
                    {opp.tier2_signals?.keywords_msft?.length
                      ? ` MSFT: ${opp.tier2_signals.keywords_msft.join(", ")}`
                      : ""}
                    {opp.tier2_signals?.keywords_aws?.length
                      ? ` AWS: ${opp.tier2_signals.keywords_aws.join(", ")}`
                      : ""}
                    {!opp.tier2_signals && "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleAction(opp.id, true)}
                        disabled={actioningId === opp.id}
                      >
                        Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleAction(opp.id, false)}
                        disabled={actioningId === opp.id}
                      >
                        Reject
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  No Tier 2 opportunities pending review.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
