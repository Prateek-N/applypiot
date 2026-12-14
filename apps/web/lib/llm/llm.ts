import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import OpenAI from "openai";
import { z } from "zod";
import { MODELS } from "@/lib/env";

export type Tier = "smart" | "fast";

export interface LlmCall<S extends z.ZodType> {
  /** For logs only — never log prompt contents (section 11). */
  name: string;
  tier: Tier;
  system: string;
  prompt: string;
  schema: S;
  maxTokens?: number;
}

export class LlmError extends Error {
  constructor(
    message: string,
    readonly attempts: string[],
  ) {
    super(message);
  }
}

let anthropic: Anthropic | undefined;
let openai: OpenAI | undefined;

function anthropicClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  anthropic ??= new Anthropic({ maxRetries: 2, timeout: 120_000 });
  return anthropic;
}

function openaiClient(): OpenAI | null {
  if (!process.env.OPENAI_API_KEY) return null;
  openai ??= new OpenAI({ maxRetries: 2, timeout: 120_000 });
  return openai;
}

function jsonInstruction(schema: z.ZodType): string {
  return `\n\nRespond with a single JSON object and nothing else. It must validate against this JSON Schema:\n${JSON.stringify(
    z.toJSONSchema(schema, { unrepresentable: "any" }),
  )}`;
}

/** Pull the first top-level JSON object or array out of a model reply. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1]! : text;
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error("No JSON in reply");
  const open = body[start]!;
  const close = open === "{" ? "}" : "]";
  const end = body.lastIndexOf(close);
  if (end <= start) throw new Error("Unterminated JSON in reply");
  return JSON.parse(body.slice(start, end + 1));
}

async function viaAnthropicStructured<S extends z.ZodType>(c: LlmCall<S>): Promise<z.infer<S>> {
  const client = anthropicClient();
  if (!client) throw new Error("ANTHROPIC_API_KEY not set");
  const model = c.tier === "smart" ? MODELS.smart() : MODELS.fast();
  const res = await client.messages.parse({
    model,
    max_tokens: c.maxTokens ?? (c.tier === "smart" ? 16_000 : 4_000),
    system: c.system,
    messages: [{ role: "user", content: c.prompt }],
    // No `effort`: Haiku 4.5 (and Sonnet 4.5) reject it with a 400. The default
    // works on every model; effort is a minor optimization not worth model-gating.
    output_config: {
      format: zodOutputFormat(c.schema),
    },
  });
  if (res.stop_reason === "refusal") throw new Error("Model refused");
  if (res.stop_reason === "max_tokens") throw new Error("Output truncated (max_tokens)");
  if (res.parsed_output == null) throw new Error("No parsed output");
  return c.schema.parse(res.parsed_output);
}

async function viaAnthropicText<S extends z.ZodType>(c: LlmCall<S>): Promise<z.infer<S>> {
  const client = anthropicClient();
  if (!client) throw new Error("ANTHROPIC_API_KEY not set");
  const model = c.tier === "smart" ? MODELS.smart() : MODELS.fast();
  const res = await client.messages.create({
    model,
    max_tokens: c.maxTokens ?? (c.tier === "smart" ? 16_000 : 4_000),
    system: c.system + jsonInstruction(c.schema),
    messages: [{ role: "user", content: c.prompt }],
  });
  if (res.stop_reason === "refusal") throw new Error("Model refused");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return c.schema.parse(extractJson(text));
}

async function viaOpenAI<S extends z.ZodType>(c: LlmCall<S>): Promise<z.infer<S>> {
  const client = openaiClient();
  if (!client) throw new Error("OPENAI_API_KEY not set");
  const model = c.tier === "smart" ? MODELS.openaiSmart() : MODELS.openaiFast();
  const res = await client.chat.completions.create({
    model,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: c.system + jsonInstruction(c.schema) },
      { role: "user", content: c.prompt },
    ],
  });
  const text = res.choices[0]?.message?.content ?? "";
  return c.schema.parse(extractJson(text));
}

/**
 * One wrapper for every model call (section 10): Claude first with schema-constrained output,
 * one retry on a parse/validation failure, then OpenAI as fallback. Output is always Zod-validated.
 */
export async function llm<S extends z.ZodType>(c: LlmCall<S>): Promise<z.infer<S>> {
  const attempts: string[] = [];
  const steps: Array<[string, (c: LlmCall<S>) => Promise<z.infer<S>>]> = [
    ["anthropic:structured", viaAnthropicStructured],
    ["anthropic:retry", viaAnthropicText],
    ["openai", viaOpenAI],
  ];
  for (const [label, fn] of steps) {
    try {
      return await fn(c);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      attempts.push(`${label}: ${msg.slice(0, 200)}`);
      console.warn(`[llm] ${c.name} ${label} failed: ${msg.slice(0, 200)}`);
      // A rate limit or outage on Claude goes straight to the fallback provider.
      if (
        label === "anthropic:structured" &&
        (err instanceof Anthropic.RateLimitError ||
          err instanceof Anthropic.APIConnectionError ||
          err instanceof Anthropic.InternalServerError ||
          msg.includes("ANTHROPIC_API_KEY not set"))
      ) {
        steps.splice(1, 1);
      }
    }
  }
  throw new LlmError(`All LLM providers failed for ${c.name}`, attempts);
}

export function llmConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY);
}
