import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function ActivityPage() {
  const supabase = await createServerClient();

  const { data: activities } = await supabase
    .from("email_activity")
    .select("*, opportunities(account_name)")
    .order("sent_at", { ascending: false })
    .limit(200);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = activities ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Activity Log</h1>
        <p className="mt-1 text-muted-foreground">
          Global email activity across all users and accounts.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed p-8 text-center text-muted-foreground">
          No email activity recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>AE</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>To (PDM)</TableHead>
                <TableHead>CC (BDM)</TableHead>
                <TableHead>Cloud</TableHead>
                <TableHead>Mode</TableHead>
                <TableHead>Tier</TableHead>
                <TableHead>Template</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((activity) => {
                const accountName =
                  (activity.opportunities as { account_name: string } | null)
                    ?.account_name ?? "-";

                return (
                  <TableRow key={activity.id}>
                    <TableCell className="whitespace-nowrap text-sm">
                      {formatDate(activity.sent_at)}
                    </TableCell>
                    <TableCell className="text-sm">{activity.ae_email}</TableCell>
                    <TableCell>
                      {activity.opportunity_id ? (
                        <Link
                          href={`/accounts/${activity.opportunity_id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {accountName}
                        </Link>
                      ) : (
                        accountName
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      <div>{activity.to_name || "-"}</div>
                      <div className="text-xs text-muted-foreground">
                        {activity.to_email}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {activity.cc_name || activity.cc_email || "-"}
                    </TableCell>
                    <TableCell>
                      {activity.cloud_partner ? (
                        <Badge
                          className={
                            activity.cloud_partner === "msft"
                              ? "bg-blue-100 text-blue-800"
                              : "bg-orange-100 text-orange-800"
                          }
                        >
                          {activity.cloud_partner.toUpperCase()}
                        </Badge>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {activity.send_mode === "gmail_oauth"
                        ? "Gmail Draft"
                        : activity.send_mode === "google_doc"
                          ? "Google Doc"
                          : "-"}
                    </TableCell>
                    <TableCell className="text-center">
                      {activity.confidence_tier ?? "-"}
                    </TableCell>
                    <TableCell className="text-center">
                      {activity.template_used ?? "-"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
