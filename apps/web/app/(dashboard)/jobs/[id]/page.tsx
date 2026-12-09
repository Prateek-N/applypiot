import { notFound } from "next/navigation";
import { EmailDraftButton, ReviewActions, StatusSelect } from "@/components/job-actions";
import { Badge, Card, CardTitle } from "@/components/ui";
import { signedFileUrl } from "@/lib/blob";
import { db } from "@/lib/db/client";
import { resumeVersions } from "@/lib/db/schema";
import { getJobDetail } from "@/lib/queries";
import { fmtDate } from "@/lib/utils";

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const detail = await getJobDetail(id);
  if (!detail) notFound();
  const { job, applications, events, emails } = detail;
  const resumes = await db
    .select({ id: resumeVersions.id, label: resumeVersions.label })
    .from(resumeVersions);
  const resumeLabel = (rid: string | null) => resumes.find((r) => r.id === rid)?.label ?? "—";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">{job.title}</h1>
          <p className="text-muted-foreground">
            {job.company} · {job.location ?? "Location n/a"} · {job.ats_type} · via {job.source}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {job.score !== null ? <Badge tone="blue">Score {job.score}</Badge> : <Badge>Not scored</Badge>}
            {job.queue !== "none" ? <Badge tone="violet">{job.queue} queue</Badge> : null}
            {job.scam_flag ? <Badge tone="red">Scam flag: {job.scam_reasons.join(", ")}</Badge> : null}
            {job.salary_min || job.salary_max ? (
              <Badge>
                {job.salary_min?.toLocaleString() ?? "?"}–{job.salary_max?.toLocaleString() ?? "?"}
              </Badge>
            ) : null}
          </div>
          {job.review_reason ? <p className="mt-2 text-sm text-warn">Review: {job.review_reason}</p> : null}
        </div>
        <div className="flex flex-col items-end gap-2">
          <StatusSelect id={job.id} status={job.status} />
          <ReviewActions id={job.id} applyUrl={job.apply_url} ats={job.ats_type} />
          {job.ats_type === "email" || job.apply_url.startsWith("mailto:") ? (
            <EmailDraftButton id={job.id} />
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {applications.length === 0 ? (
            <Card>
              <CardTitle>Application</CardTitle>
              <p className="text-sm text-muted-foreground">Not applied yet.</p>
            </Card>
          ) : null}
          {applications.map((a) => (
            <Card key={a.id}>
              <CardTitle>
                Sent {fmtDate(a.submitted_at)} by {a.submitted_by === "auto" ? "overnight runner" : "me"}
              </CardTitle>
              <p className="mb-3 text-sm text-muted-foreground">Resume: {resumeLabel(a.resume_version_id)}</p>
              {a.screenshot_url ? (
                <a href={signedFileUrl("screenshot", a.id)} target="_blank" rel="noreferrer">
                  {/* biome-ignore lint/performance/noImgElement: signed private URL, not optimisable */}
                  <img
                    src={signedFileUrl("screenshot", a.id)}
                    alt="Submission screenshot"
                    className="mb-3 max-h-96 rounded border border-border"
                  />
                </a>
              ) : null}
              {a.confirmation_text ? (
                <details className="mb-3 text-sm">
                  <summary className="cursor-pointer font-medium">Confirmation page text</summary>
                  <pre className="mt-2 whitespace-pre-wrap rounded bg-muted p-2 text-xs">
                    {a.confirmation_text}
                  </pre>
                </details>
              ) : null}
              {a.cover_letter ? (
                <details className="mb-3 text-sm" open>
                  <summary className="cursor-pointer font-medium">Cover letter</summary>
                  <p className="mt-2 whitespace-pre-wrap">{a.cover_letter}</p>
                </details>
              ) : null}
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1 pr-2 font-medium">Question</th>
                    <th className="py-1 pr-2 font-medium">Answer sent</th>
                    <th className="py-1 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {a.answers.map((ans, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: static log; labels can repeat across pages
                    <tr key={`${ans.label}-${i}`} className="border-t border-border align-top">
                      <td className="py-1 pr-2">{ans.label}</td>
                      <td className="whitespace-pre-wrap py-1 pr-2">
                        {Array.isArray(ans.value) ? ans.value.join(", ") : String(ans.value ?? "—")}
                      </td>
                      <td className="py-1 text-xs text-muted-foreground">
                        {ans.source} · {ans.confidence.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ))}
          <Card>
            <CardTitle>Description</CardTitle>
            <p className="max-h-[32rem] overflow-y-auto whitespace-pre-wrap text-sm">
              {job.description || "—"}
            </p>
            <a
              href={job.apply_url}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-2 inline-block text-sm text-primary"
            >
              Apply URL ↗
            </a>
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardTitle>Match</CardTitle>
            {job.score_reasons?.filtered ? (
              <p className="text-sm">Filtered: {job.score_reasons.filtered}</p>
            ) : (
              <>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {(job.score_reasons?.reasons ?? []).map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
                {job.score_reasons?.missing?.length ? (
                  <>
                    <p className="mt-3 text-sm font-medium">Missing</p>
                    <ul className="list-disc space-y-1 pl-5 text-sm">
                      {job.score_reasons.missing.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {job.score_reasons?.seniority_fit ? (
                  <p className="mt-3 text-sm">Seniority fit: {job.score_reasons.seniority_fit}</p>
                ) : null}
              </>
            )}
          </Card>
          <Card>
            <CardTitle>Timeline</CardTitle>
            <ol className="space-y-2 text-sm">
              {events.map((e) => (
                <li key={e.id}>
                  <span className="font-medium">{e.type}</span>{" "}
                  <span className="text-muted-foreground">{fmtDate(e.created_at)}</span>
                  {Object.keys(e.payload).length ? (
                    <div className="text-xs text-muted-foreground">{JSON.stringify(e.payload)}</div>
                  ) : null}
                </li>
              ))}
            </ol>
          </Card>
          {emails.length ? (
            <Card>
              <CardTitle>Emails</CardTitle>
              <ul className="space-y-2 text-sm">
                {emails.map((m) => (
                  <li key={m.id}>
                    <Badge tone={m.suspicious ? "red" : "neutral"}>{m.classified_as}</Badge> {m.subject}
                    <div className="text-xs text-muted-foreground">
                      {m.from} · {fmtDate(m.received_at)}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
