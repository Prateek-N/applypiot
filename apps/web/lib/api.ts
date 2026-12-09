import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ZodError, type z } from "zod";
import { currentUserEmail } from "@/lib/auth";
import { safeEqual, sha256 } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { extensionTokens } from "@/lib/db/schema";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export type Caller =
  | { kind: "user"; email: string }
  | { kind: "extension"; tokenId: string }
  | { kind: "cron" };

export async function requireUser(): Promise<Caller> {
  const email = await currentUserEmail();
  if (!email) throw new HttpError(401, "Sign in required");
  return { kind: "user", email };
}

function bearer(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (!h?.toLowerCase().startsWith("bearer ")) return null;
  return h.slice(7).trim() || null;
}

export async function requireExtension(req: Request): Promise<Caller> {
  const token = bearer(req);
  if (!token) throw new HttpError(401, "Extension token required");
  const [row] = await db
    .select({ id: extensionTokens.id })
    .from(extensionTokens)
    .where(and(eq(extensionTokens.token_hash, sha256(token)), eq(extensionTokens.revoked, false)))
    .limit(1);
  if (!row) throw new HttpError(401, "Invalid or revoked extension token");
  // Fire-and-forget last_seen update.
  void db
    .update(extensionTokens)
    .set({ last_seen: new Date() })
    .where(eq(extensionTokens.id, row.id))
    .catch(() => {});
  return { kind: "extension", tokenId: row.id };
}

/** Dashboard session or paired extension token. */
export async function requireUserOrExtension(req: Request): Promise<Caller> {
  if (bearer(req)) return requireExtension(req);
  return requireUser();
}

export function requireCron(req: Request): Caller {
  const secret = process.env.CRON_SECRET;
  const token = bearer(req);
  if (!secret || !token || !safeEqual(token, secret)) throw new HttpError(401, "Bad cron secret");
  return { kind: "cron" };
}

export async function parseBody<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
  return schema.parse(json);
}

/** Wrap a route handler with uniform error handling. Never echoes request bodies into logs. */
export function route<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) return NextResponse.json({ error: err.message }, { status: err.status });
      if (err instanceof ZodError) {
        return NextResponse.json(
          { error: "Invalid request", issues: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`) },
          { status: 400 },
        );
      }
      console.error("[api] unhandled", err instanceof Error ? err.message : err);
      return NextResponse.json({ error: "Internal error" }, { status: 500 });
    }
  };
}

export function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, init);
}
