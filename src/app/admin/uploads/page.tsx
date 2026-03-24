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
import type { UploadBatch } from "@/lib/types";

const FILE_TYPE_LABELS: Record<string, string> = {
  sfdc_export: "SFDC Export",
  msft_partner_list: "MSFT Partner List",
  aws_partner_list: "AWS Partner List",
  sku_table: "SKU Table",
  ae_bdm_mapping: "AE-BDM Mapping",
};

// Partner lists warn at 90 days, SFDC at 30 days
const STALENESS_THRESHOLDS: Record<string, number> = {
  sfdc_export: 30,
  msft_partner_list: 90,
  aws_partner_list: 90,
  sku_table: 90,
  ae_bdm_mapping: 90,
};

function getDaysSince(dateStr: string): number {
  const uploadDate = new Date(dateStr);
  const now = new Date();
  return Math.floor((now.getTime() - uploadDate.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function UploadHistoryPage() {
  const supabase = await createServerClient();

  const { data: batches } = await supabase
    .from("upload_batches")
    .select("*")
    .order("uploaded_at", { ascending: false });

  const uploads: UploadBatch[] = batches ?? [];

  // Find latest upload per file type for staleness warnings
  const latestByType: Record<string, UploadBatch> = {};
  for (const batch of uploads) {
    if (!latestByType[batch.file_type]) {
      latestByType[batch.file_type] = batch;
    }
  }

  const staleTypes = Object.entries(latestByType)
    .filter(([fileType, batch]) => {
      const threshold = STALENESS_THRESHOLDS[fileType] ?? 90;
      return getDaysSince(batch.uploaded_at) > threshold;
    })
    .map(([fileType]) => FILE_TYPE_LABELS[fileType] || fileType);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Upload History</h1>
        <p className="mt-1 text-muted-foreground">
          All file uploads with timestamps and metadata.
        </p>
      </div>

      {staleTypes.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <strong>Stale data warning:</strong> The following file types have not been
          updated recently: {staleTypes.join(", ")}. Consider re-uploading fresh data.
        </div>
      )}

      {uploads.length === 0 ? (
        <div className="rounded-md border border-dashed p-8 text-center text-muted-foreground">
          No uploads yet. Go to the Admin Panel to upload files.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File Type</TableHead>
                <TableHead>Filename</TableHead>
                <TableHead className="text-right">Rows</TableHead>
                <TableHead>Uploaded By</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Age</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {uploads.map((batch) => {
                const days = getDaysSince(batch.uploaded_at);
                const threshold = STALENESS_THRESHOLDS[batch.file_type] ?? 90;
                const isStale = days > threshold;

                return (
                  <TableRow key={batch.id}>
                    <TableCell className="font-medium">
                      {FILE_TYPE_LABELS[batch.file_type] || batch.file_type}
                    </TableCell>
                    <TableCell className="font-mono text-sm">
                      {batch.filename || "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      {batch.row_count ?? "-"}
                    </TableCell>
                    <TableCell>{batch.uploaded_by || "-"}</TableCell>
                    <TableCell>{formatDate(batch.uploaded_at)}</TableCell>
                    <TableCell>
                      {isStale ? (
                        <Badge className="bg-amber-100 text-amber-800">
                          {days}d old
                        </Badge>
                      ) : (
                        <span className="text-sm text-muted-foreground">{days}d</span>
                      )}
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
