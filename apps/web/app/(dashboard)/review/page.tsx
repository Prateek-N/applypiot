import Link from "next/link";
import { ReviewActions } from "@/components/job-actions";
import { Badge, Card } from "@/components/ui";
import { listJobs } from "@/lib/queries";

/** Review queue (F7.4): each card shows why it is here, with Approve / Open / Skip. */
export default async function ReviewPage() {
  const rows = (await listJobs({ queue: "review", limit: 500 })).filter(
    (r) => r.status === "queued" || r.status === "failed",
  );
  rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Review queue ({rows.length})</h1>
      {rows.length === 0 ? <p className="text-muted-foreground">Nothing to review.</p> : null}
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((j) => (
          <Card key={j.id} className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link href={`/jobs/${j.id}`} className="font-semibold hover:underline">
                  {j.title}
                </Link>
                <div className="text-sm text-muted-foreground">
                  {j.company} · {j.location ?? "—"} · {j.ats_type}
                </div>
              </div>
              <div className="flex gap-1">
                {j.score !== null ? <Badge tone="blue">{j.score}</Badge> : null}
                {j.status === "failed" ? <Badge tone="red">failed</Badge> : null}
                {j.scam_flag ? <Badge tone="red">scam?</Badge> : null}
              </div>
            </div>
            {j.review_reason ? <p className="text-sm text-warn">{j.review_reason}</p> : null}
            <ReviewActions id={j.id} applyUrl={j.apply_url} ats={j.ats_type} />
          </Card>
        ))}
      </div>
    </div>
  );
}
