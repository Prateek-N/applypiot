"use client";

import { type ProfileData, ProfileDataSchema } from "@applypilot/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button, Card, CardTitle, Input, Label, Textarea } from "@/components/ui";
import { api } from "@/lib/utils";

/* ---------------------------------------------------------------- */
/* Resumes (F1.1, F1.3)                                              */
/* ---------------------------------------------------------------- */

interface ResumeRow {
  id: string;
  label: string;
  tags: string[];
  filename: string;
  is_default: boolean;
  url: string;
}

export function ResumesPanel() {
  const router = useRouter();
  const [rows, setRows] = useState<ResumeRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    api<ResumeRow[]>("/api/resumes")
      .then(setRows)
      .catch(() => setRows([]));
  }, []);
  useEffect(load, [load]);

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("parse", form.get("parse") ? "true" : "false");
    setBusy(true);
    setMsg("Uploading and parsing…");
    try {
      const res = await api<{ profile_draft: ProfileData | null }>("/api/profile/parse-resume", {
        method: "POST",
        body: form,
      });
      if (res.profile_draft) {
        sessionStorage.setItem("applypilot:profile-draft", JSON.stringify(res.profile_draft));
        // Push the draft into the Profile form below live, without a page reload.
        window.dispatchEvent(new CustomEvent("applypilot:profile-draft", { detail: res.profile_draft }));
        setMsg("Parsed ✓ — your details were filled into the Profile form below. Review and Save.");
      } else setMsg("Uploaded (parsing was off).");
      load();
      router.refresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Resumes</CardTitle>
      <form onSubmit={upload} className="mb-4 grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto_auto] md:items-end">
        <div>
          <Label htmlFor="file">PDF or DOCX</Label>
          <Input id="file" name="file" type="file" accept=".pdf,.docx" required />
        </div>
        <div>
          <Label htmlFor="label">Label</Label>
          <Input id="label" name="label" placeholder="e.g. Backend" />
        </div>
        <div>
          <Label htmlFor="tags">Tags (role types, comma-separated)</Label>
          <Input id="tags" name="tags" placeholder="backend, platform, go" />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="parse" defaultChecked /> Parse into profile
        </label>
        <Button disabled={busy}>Upload</Button>
      </form>
      {msg ? <p className="mb-3 text-sm text-muted-foreground">{msg}</p> : null}
      <ul className="divide-y divide-border text-sm">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-2">
            <a href={r.url} className="font-medium hover:underline">
              {r.label}
            </a>
            <span className="text-muted-foreground">{r.filename}</span>
            <Input
              className="h-8 max-w-xs"
              defaultValue={r.tags.join(", ")}
              aria-label="Tags"
              onBlur={(e) =>
                api(`/api/resumes/${r.id}`, {
                  method: "PATCH",
                  json: {
                    tags: e.target.value
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean),
                  },
                })
              }
            />
            {r.is_default ? (
              <span className="text-xs text-ok">default</span>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  api(`/api/resumes/${r.id}`, { method: "PATCH", json: { is_default: true } }).then(load)
                }
              >
                Make default
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-danger"
              onClick={() =>
                confirm(`Delete ${r.label}?`) && api(`/api/resumes/${r.id}`, { method: "DELETE" }).then(load)
              }
            >
              Delete
            </Button>
          </li>
        ))}
        {rows.length === 0 ? <li className="py-2 text-muted-foreground">No resumes yet.</li> : null}
      </ul>
    </Card>
  );
}

/* ---------------------------------------------------------------- */
/* Profile editor (F1.1)                                             */
/* ---------------------------------------------------------------- */

const FormSchema = z.object({
  first_name: z.string(),
  last_name: z.string(),
  email: z.string().email().or(z.literal("")),
  phone: z.string(),
  location: z.string(),
  city: z.string(),
  country: z.string(),
  linkedin: z.string(),
  github: z.string(),
  portfolio: z.string(),
  headline: z.string(),
  summary: z.string(),
  skills: z.string(),
  certifications: z.string(),
  experience_json: z.string().refine((s) => {
    try {
      return Array.isArray(JSON.parse(s));
    } catch {
      return false;
    }
  }, "Must be a JSON array"),
  education_json: z.string().refine((s) => {
    try {
      return Array.isArray(JSON.parse(s));
    } catch {
      return false;
    }
  }, "Must be a JSON array"),
  salary_min: z.string(),
  salary_max: z.string(),
  salary_currency: z.string().length(3),
});
type FormValues = z.infer<typeof FormSchema>;

function toForm(
  p: ProfileData,
  salary: { min: number | null; max: number | null; currency: string },
): FormValues {
  return {
    ...p.contact,
    ...{ linkedin: p.links.linkedin, github: p.links.github, portfolio: p.links.portfolio },
    headline: p.headline,
    summary: p.summary,
    skills: p.skills.map((s) => (s.years ? `${s.name}:${s.years}` : s.name)).join(", "),
    certifications: p.certifications.join("\n"),
    experience_json: JSON.stringify(p.experience, null, 2),
    education_json: JSON.stringify(p.education, null, 2),
    salary_min: salary.min?.toString() ?? "",
    salary_max: salary.max?.toString() ?? "",
    salary_currency: salary.currency,
  };
}

export function ProfilePanel({
  initial,
  salary,
}: {
  initial: ProfileData;
  salary: { min: number | null; max: number | null; currency: string };
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: toForm(initial, salary),
  });

  const applyDraft = useCallback(
    (raw: unknown, note: string) => {
      try {
        form.reset(toForm(ProfileDataSchema.parse(raw), salary));
        setMsg(note);
        return true;
      } catch {
        return false;
      }
    },
    [form, salary],
  );

  // On mount, pick up a draft parked in sessionStorage (e.g. after a page reload).
  useEffect(() => {
    const draft = sessionStorage.getItem("applypilot:profile-draft");
    if (draft) applyDraft(JSON.parse(draft), "Showing the parsed draft — not saved yet.");
  }, [applyDraft]);

  // Live: when a resume is parsed above, fill the form immediately and scroll here.
  useEffect(() => {
    function onDraft(e: Event) {
      if (applyDraft((e as CustomEvent).detail, "Filled from your resume — review and Save.")) {
        formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
    window.addEventListener("applypilot:profile-draft", onDraft);
    return () => window.removeEventListener("applypilot:profile-draft", onDraft);
  }, [applyDraft]);

  async function onSubmit(v: FormValues) {
    const data: ProfileData = ProfileDataSchema.parse({
      contact: {
        first_name: v.first_name,
        last_name: v.last_name,
        email: v.email,
        phone: v.phone,
        location: v.location,
        city: v.city,
        country: v.country,
      },
      links: { linkedin: v.linkedin, github: v.github, portfolio: v.portfolio, other: initial.links.other },
      headline: v.headline,
      summary: v.summary,
      experience: JSON.parse(v.experience_json),
      education: JSON.parse(v.education_json),
      skills: v.skills
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
          const [name, years] = s.split(":");
          return { name: name!.trim(), years: years ? Number(years) : null };
        }),
      certifications: v.certifications
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    });
    try {
      await api("/api/profile", {
        method: "PUT",
        json: {
          data,
          salary_min: v.salary_min ? Number(v.salary_min) : null,
          salary_max: v.salary_max ? Number(v.salary_max) : null,
          salary_currency: v.salary_currency.toUpperCase(),
        },
      });
      sessionStorage.removeItem("applypilot:profile-draft");
      setMsg("Saved.");
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  const field = (
    name: keyof FormValues,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} {...form.register(name)} {...props} />
      {form.formState.errors[name] ? (
        <p className="mt-1 text-xs text-danger">{form.formState.errors[name]?.message}</p>
      ) : null}
    </div>
  );

  return (
    <Card>
      <CardTitle>Profile</CardTitle>
      <form ref={formRef} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          {field("first_name", "First name")}
          {field("last_name", "Last name")}
          {field("email", "Email", { type: "email" })}
          {field("phone", "Phone")}
          {field("location", "Location (as you'd write it on a form)")}
          {field("city", "City")}
          {field("country", "Country")}
          {field("linkedin", "LinkedIn URL")}
          {field("github", "GitHub URL")}
          {field("portfolio", "Portfolio / website")}
          {field("salary_min", "Salary range — min", { inputMode: "numeric" })}
          {field("salary_max", "Salary range — max", { inputMode: "numeric" })}
          {field("salary_currency", "Currency")}
        </div>
        {field("headline", "Headline")}
        <div>
          <Label htmlFor="summary">Summary</Label>
          <Textarea id="summary" rows={3} {...form.register("summary")} />
        </div>
        {field("skills", "Skills (comma-separated, optional years as name:years)")}
        <div>
          <Label htmlFor="certifications">Certifications (one per line)</Label>
          <Textarea id="certifications" rows={2} {...form.register("certifications")} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <Label htmlFor="experience_json">Experience (JSON)</Label>
            <Textarea
              id="experience_json"
              rows={14}
              className="font-mono text-xs"
              {...form.register("experience_json")}
            />
            {form.formState.errors.experience_json ? (
              <p className="mt-1 text-xs text-danger">{form.formState.errors.experience_json.message}</p>
            ) : null}
          </div>
          <div>
            <Label htmlFor="education_json">Education (JSON)</Label>
            <Textarea
              id="education_json"
              rows={14}
              className="font-mono text-xs"
              {...form.register("education_json")}
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            Save profile
          </Button>
          {msg ? <span className="text-sm text-muted-foreground">{msg}</span> : null}
        </div>
      </form>
    </Card>
  );
}
