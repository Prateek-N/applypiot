export function appUrl(): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL)
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export const MODELS = {
  smart: () => process.env.MODEL_SMART || "claude-haiku-4-5",
  fast: () => process.env.MODEL_FAST || "claude-haiku-4-5",
  openaiSmart: () => process.env.OPENAI_MODEL_SMART || "gpt-5",
  openaiFast: () => process.env.OPENAI_MODEL_FAST || "gpt-5-mini",
};
