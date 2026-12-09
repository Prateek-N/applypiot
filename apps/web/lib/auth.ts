import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

function allowed(email: string | null | undefined): boolean {
  const allow = process.env.ALLOWED_EMAIL?.trim().toLowerCase();
  return Boolean(allow && email && email.trim().toLowerCase() === allow);
}

/** Single-user lock: only ALLOWED_EMAIL may sign in (section 11). */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 14 },
  pages: { signIn: "/login", error: "/login" },
  trustHost: true,
  callbacks: {
    signIn({ profile }) {
      return Boolean(profile?.email_verified) && allowed(profile?.email);
    },
    session({ session }) {
      return session;
    },
  },
});

export async function currentUserEmail(): Promise<string | null> {
  const session = await auth();
  const email = session?.user?.email ?? null;
  return allowed(email) ? email : null;
}
