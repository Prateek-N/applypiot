import { NextResponse } from "next/server";
import { requireUser, route } from "@/lib/api";
import { appUrl } from "@/lib/env";
import { exchangeGmailCode, verifyGmailState } from "@/lib/gmail";

export const GET = route(async (req: Request) => {
  await requireUser();
  const p = new URL(req.url).searchParams;
  const back = new URL(`${appUrl()}/settings`);
  back.searchParams.set("tab", "gmail");
  if (!verifyGmailState(p.get("state")) || !p.get("code")) {
    back.searchParams.set("gmail", "error");
    return NextResponse.redirect(back);
  }
  try {
    await exchangeGmailCode(p.get("code")!);
    back.searchParams.set("gmail", "connected");
  } catch (err) {
    console.warn("[gmail] connect failed", err instanceof Error ? err.message : err);
    back.searchParams.set("gmail", "error");
  }
  return NextResponse.redirect(back);
});
