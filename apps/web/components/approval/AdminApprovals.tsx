"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

type Status = "pending" | "approved" | "revoked";

const STATUS_LABEL: Record<Status, string> = {
  pending: "Pending",
  approved: "Approved",
  revoked: "Revoked",
};

/** /admin/approvals — approve or revoke accounts. Admin-only (enforced server-side too). */
export function AdminApprovals() {
  const he = useLocale().lang === "he";
  const labels: Record<Status, string> = he
    ? { pending: "בהמתנה", approved: "אושר", revoked: "הגישה בוטלה" }
    : STATUS_LABEL;
  const [waiting, setWaiting] = useState(false);
  const me = useQuery(api.approval.myStatus);
  const rows = useQuery(api.approval.listForAdmin, me?.isAdmin ? {} : "skip");
  const setStatus = useMutation(api.approval.setStatus);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (me === undefined) {
    return <p className="p-6 text-sm text-muted-foreground">{he ? "בטעינה…" : "Loading…"}</p>;
  }
  if (!me?.isAdmin) {
    return (
      <div className="p-6">
        <h1 className="text-lg font-semibold">{he ? "למנהלים בלבד" : "Admins only"}</h1>
        <p className="text-sm text-muted-foreground">{he ? "עמוד זה מיועד למנהלי Tempo." : "This page is for the Tempo admin."}</p>
      </div>
    );
  }

  async function change(userId: Id<"users">, status: Status) {
    setBusy(userId);
    setError(null);
    try {
      await setStatus({ userId, status });
    } catch {
      setError(he ? "השינוי לא נשמר. כדאי לנסות שוב." : "That didn't save. Try again?");
    } finally {
      setBusy(null);
    }
  }

  const pendingCount = rows?.filter((r) => r.status === "pending").length ?? 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6" data-testid="admin-approvals">
      <header className="space-y-1">
        <h1 className="tp-pagehead__title">{he ? "אישור חשבונות" : "Account approvals"}</h1>
        <p className="text-sm text-muted-foreground">
          {rows === undefined ? (he ? "החשבונות בטעינה…" : "Loading accounts…") : he ? `${pendingCount} ממתינים לאישור` : `${pendingCount} waiting for approval.`}
        </p>
      </header>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" className="size-5 accent-primary" checked={waiting}
          onChange={(event) => setWaiting(event.target.checked)} />
        {he ? "רק חשבונות שממתינים לאישור" : "Show pending only"}
      </label>
      {rows && (waiting ? !pendingCount : !rows.length) && (
        <output>{he ? "אין חשבונות להצגה" : "No accounts to show"}</output>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <ul className="space-y-3">
        {(rows ?? []).filter((row) => !waiting || row.status === "pending").map((row) => (
          <li key={row._id} className="tp-card flex flex-wrap items-center gap-3" data-status={row.status}>
            <div className="min-w-0 flex-1 basis-56">
              <bdi className="font-medium wrap-anywhere">{row.email}</bdi>
              <p className="text-xs text-muted-foreground">
                {labels[row.status]}
                {row.isAdmin ? (he ? " · מנהל" : " · admin") : ""} · {he ? "הצטרפות" : "joined"} {new Date(row.createdAt).toLocaleDateString(he ? "he-IL" : "en-US")}
              </p>
            </div>
            {row.isAdmin ? null : (
              <div className="flex flex-wrap gap-2">
                {row.status !== "approved" ? (
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={busy !== null}
                    onClick={() => change(row._id, "approved")}
                  >
                    {he ? "אישור" : "Approve"}
                  </Button>
                ) : null}
                {row.status !== "revoked" ? (
                  <Button
                    type="button"
                    className="min-h-11"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={() => change(row._id, "revoked")}
                  >
                    {he ? "ביטול גישה" : "Revoke"}
                  </Button>
                ) : null}
                {row.status === "revoked" ? (
                  <Button
                    type="button"
                    className="min-h-11"
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => change(row._id, "pending")}
                  >
                    {he ? "החזרה להמתנה" : "Back to pending"}
                  </Button>
                ) : null}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
