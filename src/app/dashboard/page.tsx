import { createServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function DashboardPage() {
  const supabase = await createServerClient();

  const [
    { count: totalOpportunities },
    { count: msftMatches },
    { count: awsMatches },
    { count: tier1Count },
    { count: tier2Count },
    { count: tier3Count },
    { data: lastUploads },
  ] = await Promise.all([
    supabase.from("opportunities").select("*", { count: "exact", head: true }),
    supabase
      .from("account_matches")
      .select("*", { count: "exact", head: true })
      .eq("cloud_partner", "msft")
      .in("status", ["auto_confirmed", "confirmed"]),
    supabase
      .from("account_matches")
      .select("*", { count: "exact", head: true })
      .eq("cloud_partner", "aws")
      .in("status", ["auto_confirmed", "confirmed"]),
    supabase
      .from("opportunities")
      .select("*", { count: "exact", head: true })
      .eq("confidence_tier", 1),
    supabase
      .from("opportunities")
      .select("*", { count: "exact", head: true })
      .eq("confidence_tier", 2),
    supabase
      .from("opportunities")
      .select("*", { count: "exact", head: true })
      .eq("confidence_tier", 3),
    supabase
      .from("upload_batches")
      .select("file_type, uploaded_at")
      .order("uploaded_at", { ascending: false }),
  ]);

  const lastUploadByType: Record<string, string> = {};
  if (lastUploads) {
    for (const batch of lastUploads) {
      if (!lastUploadByType[batch.file_type]) {
        lastUploadByType[batch.file_type] = batch.uploaded_at;
      }
    }
  }

  const fileTypeLabels: Record<string, string> = {
    sfdc_export: "SFDC Export",
    msft_partner_list: "MSFT Partner List",
    aws_partner_list: "AWS Partner List",
    sku_table: "SKU Table",
    ae_bdm_mapping: "AE-BDM Mapping",
  };

  function formatDate(dateStr: string | undefined) {
    if (!dateStr) return "Never";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold text-foreground">Dashboard</h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Opportunities
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{totalOpportunities ?? 0}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              MSFT Matched Accounts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{msftMatches ?? 0}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              AWS Matched Accounts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{awsMatches ?? 0}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tier 1 - Confirmed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-green-600">{tier1Count ?? 0}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tier 2 - Needs Review
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-amber-600">{tier2Count ?? 0}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tier 3 - Not Detected
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold text-gray-400">{tier3Count ?? 0}</p>
          </CardContent>
        </Card>
      </div>

      <div>
        <h2 className="mb-4 text-xl font-semibold text-foreground">Last Upload Dates</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(fileTypeLabels).map(([key, label]) => (
            <Card key={key}>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {label}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-lg font-semibold">
                  {formatDate(lastUploadByType[key])}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
