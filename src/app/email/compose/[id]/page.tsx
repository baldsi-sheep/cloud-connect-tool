"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface EmailDraft {
  to: string;
  cc: string;
  subject: string;
  body: string;
}

export default function EmailComposePage() {
  const { id } = useParams<{ id: string }>();
  const [draft, setDraft] = useState<EmailDraft>({
    to: "",
    cc: "",
    subject: "",
    body: "",
  });
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    async function fetchDraft() {
      try {
        const res = await fetch(`/api/email/generate?opportunity_id=${id}`);
        if (res.ok) {
          const data = await res.json();
          setDraft({
            to: data.to ?? "",
            cc: data.cc ?? "",
            subject: data.subject ?? "",
            body: data.body ?? "",
          });
        }
      } finally {
        setLoading(false);
      }
    }
    fetchDraft();
  }, [id]);

  async function handleCreateGmailDraft() {
    setSending(true);
    setStatus(null);
    try {
      const res = await fetch("/api/email/gmail-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunity_id: id, ...draft }),
      });
      if (res.ok) {
        setStatus("Gmail draft created successfully.");
      } else {
        setStatus("Failed to create Gmail draft.");
      }
    } finally {
      setSending(false);
    }
  }

  async function handleExportToDoc() {
    setExporting(true);
    setStatus(null);
    try {
      const res = await fetch("/api/email/export-doc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunity_id: id, ...draft }),
      });
      if (res.ok) {
        const data = await res.json();
        setStatus("Exported to Google Doc.");
        if (data.url) {
          window.open(data.url, "_blank");
        }
      } else {
        setStatus("Failed to export to Google Doc.");
      }
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        Generating email draft...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-3xl font-bold text-foreground">Compose Email</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Email Draft</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="to">To</Label>
            <Input
              id="to"
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
              placeholder="recipient@example.com"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="cc">CC</Label>
            <Input
              id="cc"
              value={draft.cc}
              onChange={(e) => setDraft({ ...draft, cc: e.target.value })}
              placeholder="cc@example.com"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="subject">Subject</Label>
            <Input
              id="subject"
              value={draft.subject}
              onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
              placeholder="Email subject"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="body">Body</Label>
            <Textarea
              id="body"
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              rows={16}
              className="font-mono text-sm"
            />
          </div>

          {status && (
            <p className="rounded-md bg-muted p-3 text-sm text-foreground">{status}</p>
          )}

          <div className="flex items-center gap-3 pt-2">
            <Button onClick={handleCreateGmailDraft} disabled={sending || exporting}>
              {sending ? "Creating Draft..." : "Create Gmail Draft"}
            </Button>
            <Button
              variant="outline"
              onClick={handleExportToDoc}
              disabled={sending || exporting}
            >
              {exporting ? "Exporting..." : "Export to Google Doc"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
