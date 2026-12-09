import { NextResponse } from "next/server";
import { requireUser, route } from "@/lib/api";
import { gmailAuthUrl } from "@/lib/gmail";

/** Start Google OAuth for Gmail (gmail.readonly + gmail.compose). App stays in Testing mode. */
export const GET = route(async () => {
  await requireUser();
  return NextResponse.redirect(gmailAuthUrl());
});
