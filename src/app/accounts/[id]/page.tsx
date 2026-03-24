import { createServerClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import type { Opportunity, AccountMatch, PartnerAccount, EmailActivity, AccountNote, SkuLookup } from "@/lib/types";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function AccountDetailPage({ params }: PageProps) {
  const { id } = await params;
  const supabase = await createServerClient();

  const { data: opportunity } = await supabase
    .from("opportunities")
    .select("*")
    .eq("id", id)
    .single();

  if (!opportunity) {
    notFound();
  }

  const opp = opportunity as Opportunity;

  const [
    { data: matches },
    { data: emailActivity },
    { data: notes },
    { data: skuData },
  ] = await Promise.all([
    supabase
      .from("account_matches")
      .select("*, partner_account:partner_accounts (*)")
      .eq("opportunity_id", id)
      .in("status", ["auto_confirmed", "confirmed"]),
    supabase
      .from("email_activity")
      .select("*")
      .eq("opportunity_id", id)
      .order("sent_at", { ascending: false }),
    supabase
      .from("account_notes")
      .select("*")
      .eq("opportunity_id", id)
      .order("created_at", { ascending: false }),
    opp.sku_code
      ? supabase.from("sku_lookups").select("*").eq("sku_code", opp.sku_code).single()
      : Promise.resolve({ data: null }),
  ]);

  const typedMatches = (matches ?? []) as (AccountMatch & { partner_account: PartnerAccount })[];
  const typedEmails = (emailActivity ?? []) as EmailActivity[];
  const typedNotes = (notes ?? []) as AccountNote[];
  const sku = skuData as SkuLookup | null;

  const canGenerateEmail =
    opp.confidence_tier === 1 || (opp.confidence_tier === 2 && opp.ae_confirmed);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">{opp.account_name}</h1>
          <p className="text-muted-foreground">{opp.opportunity_name}</p>
        </div>
        <div className="flex items-center gap-3">
          <TierBadge tier={opp.confidence_tier} />
          {opp.confidence_tier === 2 && opp.ae_confirmed && (
            <Badge variant="success">AE Confirmed</Badge>
          )}
        </div>
      </div>

      {/* Opportunity Details */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Opportunity Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <DetailRow label="Stage" value={opp.stage} />
            <DetailRow
              label="ARR"
              value={opp.arr != null ? `$${opp.arr.toLocaleString()}` : null}
            />
            <DetailRow label="Close Date" value={opp.close_date} />
            <DetailRow label="Owner" value={opp.owner_name ?? opp.owner_email} />
            <DetailRow label="Cloud Partner (SFDC)" value={opp.cloud_partner_sfdc} />
            <DetailRow
              label="Inferred Cloud Partner"
              value={opp.inferred_cloud_partner?.toUpperCase()}
            />
            <DetailRow label="SKU" value={opp.sku_code} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Contacts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <DetailRow label="EB Name" value={opp.eb_name} />
            <DetailRow label="EB Title" value={opp.eb_title} />
            <DetailRow label="EB Email" value={opp.eb_email} />
            <DetailRow label="Champion Name" value={opp.champion_name} />
            <DetailRow label="Champion Title" value={opp.champion_title} />
            <DetailRow label="Champion Email" value={opp.champion_email} />
          </CardContent>
        </Card>
      </div>

      {/* SKU Info */}
      {sku && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">SKU Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <DetailRow label="Product Name" value={sku.product_name} />
            <DetailRow
              label="Azure Marketplace"
              value={sku.azure_marketplace ? "Yes" : "No"}
            />
            <DetailRow
              label="AWS Marketplace"
              value={sku.aws_marketplace ? "Yes" : "No"}
            />
            <DetailRow
              label="Co-sell Eligible (MSFT)"
              value={sku.cosell_eligible_msft ? "Yes" : "No"}
            />
            <DetailRow
              label="Co-sell Eligible (AWS)"
              value={sku.cosell_eligible_aws ? "Yes" : "No"}
            />
            {sku.positioning_copy && (
              <div>
                <p className="text-sm font-medium text-muted-foreground">Positioning</p>
                <p className="text-sm">{sku.positioning_copy}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Partner Matches */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Partner Matches</CardTitle>
        </CardHeader>
        <CardContent>
          {typedMatches.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cloud Partner</TableHead>
                  <TableHead>Partner Account</TableHead>
                  <TableHead>PDM Name</TableHead>
                  <TableHead>PDM Email</TableHead>
                  <TableHead>Match Method</TableHead>
                  <TableHead className="text-right">Score</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {typedMatches.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>
                      <Badge variant="outline" className="uppercase">
                        {m.cloud_partner}
                      </Badge>
                    </TableCell>
                    <TableCell>{m.partner_account?.account_name ?? "—"}</TableCell>
                    <TableCell>{m.partner_account?.pdm_name ?? "—"}</TableCell>
                    <TableCell>{m.partner_account?.pdm_email ?? "—"}</TableCell>
                    <TableCell className="capitalize">{m.match_method ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      {m.match_score != null ? `${Math.round(m.match_score * 100)}%` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">No partner matches found.</p>
          )}
        </CardContent>
      </Card>

      {/* Notes */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Notes</CardTitle>
        </CardHeader>
        <CardContent>
          {opp.notes && (
            <div className="mb-4 rounded-md bg-muted p-3">
              <p className="text-sm font-medium text-muted-foreground">Opportunity Notes</p>
              <p className="mt-1 text-sm">{opp.notes}</p>
            </div>
          )}
          {typedNotes.length > 0 ? (
            <div className="space-y-3">
              {typedNotes.map((note) => (
                <div key={note.id} className="rounded-md border p-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{note.author_email ?? "System"}</span>
                    <span>{new Date(note.created_at).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 text-sm">{note.note}</p>
                </div>
              ))}
            </div>
          ) : (
            !opp.notes && (
              <p className="text-sm text-muted-foreground">No notes recorded.</p>
            )
          )}
        </CardContent>
      </Card>

      {/* Generate Email Button */}
      <div className="flex items-center gap-4">
        {canGenerateEmail ? (
          <Link
            href={`/email/compose/${opp.id}`}
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground ring-offset-background transition-colors hover:bg-primary/90"
          >
            Generate Email
          </Link>
        ) : (
          <div className="group relative">
            <button
              disabled
              className="inline-flex h-10 cursor-not-allowed items-center justify-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground opacity-50"
            >
              Generate Email
            </button>
            <div className="absolute bottom-full left-0 mb-2 hidden rounded-md bg-foreground px-3 py-1.5 text-xs text-background group-hover:block">
              {opp.confidence_tier === 3
                ? "Not available for Tier 3 opportunities"
                : "Requires AE confirmation for Tier 2 opportunities"}
            </div>
          </div>
        )}
      </div>

      {/* Email Activity History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Email Activity History</CardTitle>
        </CardHeader>
        <CardContent>
          {typedEmails.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Template</TableHead>
                  <TableHead>Send Mode</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {typedEmails.map((email) => (
                  <TableRow key={email.id}>
                    <TableCell className="whitespace-nowrap">
                      {new Date(email.sent_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell>{email.to_name ?? email.to_email}</TableCell>
                    <TableCell>{email.subject ?? "—"}</TableCell>
                    <TableCell>{email.template_used ?? "—"}</TableCell>
                    <TableCell className="capitalize">
                      {email.send_mode?.replace("_", " ") ?? "—"}
                    </TableCell>
                    <TableCell>
                      {email.gmail_message_id ? (
                        <Badge variant="success">Sent</Badge>
                      ) : email.google_doc_url ? (
                        <a
                          href={email.google_doc_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline"
                        >
                          View Doc
                        </a>
                      ) : (
                        <Badge variant="muted">Draft</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">No email activity recorded.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-sm font-medium text-muted-foreground">{label}</span>
      <span className="text-sm">{value ?? "—"}</span>
    </div>
  );
}
