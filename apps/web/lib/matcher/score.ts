import type { ProfileData } from "@applypilot/shared";
import { llm } from "@/lib/llm/llm";
import { SCORE_SYSTEM } from "@/lib/llm/prompts";
import { type LlmScore, LlmScoreSchema } from "@/lib/llm/schemas";
import { clipTokens } from "@/lib/text";

export function profileSummary(p: ProfileData): string {
  const exp = p.experience
    .slice(0, 5)
    .map((e) => `- ${e.title} at ${e.company} (${e.start ?? "?"}–${e.current ? "present" : (e.end ?? "?")})`)
    .join("\n");
  const skills = p.skills.map((s) => (s.years ? `${s.name} (${s.years}y)` : s.name)).join(", ");
  const edu = p.education.map((e) => [e.degree, e.field, e.school].filter(Boolean).join(", ")).join("; ");
  return `Headline: ${p.headline}\nLocation: ${p.contact.location}\nExperience:\n${exp}\nSkills: ${skills}\nEducation: ${edu}\nCertifications: ${p.certifications.join(", ")}`;
}

export interface ScoreJob {
  company: string;
  title: string;
  location: string | null;
  description: string | null;
  salary_min: number | null;
  salary_max: number | null;
}

/** AI score 0–100 with reasons and missing requirements (F4.2), Haiku-class model. */
export async function scoreJob(job: ScoreJob, summary: string, seniority: string[]): Promise<LlmScore> {
  const salary =
    job.salary_min || job.salary_max
      ? `Salary: ${job.salary_min ?? "?"}–${job.salary_max ?? "?"}`
      : "Salary: not posted";
  const prompt = `<candidate>\n${summary}\nTarget seniority: ${seniority.join(", ") || "any"}\n</candidate>

<job>
Company: ${job.company}
Title: ${job.title}
Location: ${job.location ?? "unknown"}
${salary}
<job_description>
${clipTokens(job.description ?? "", 3000)}
</job_description>
</job>`;
  const out = await llm({
    name: "score",
    tier: "fast",
    system: SCORE_SYSTEM,
    prompt,
    schema: LlmScoreSchema,
    maxTokens: 1500,
  });
  return { ...out, score: Math.max(0, Math.min(100, Math.round(out.score))) };
}
