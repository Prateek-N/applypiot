import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { currentUserEmail, signIn } from "@/lib/auth";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUserEmail()) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm p-6 text-center">
        <h1 className="text-xl font-semibold">ApplyPilot</h1>
        <p className="mt-1 text-sm text-muted-foreground">Private dashboard. One account only.</p>
        {error ? (
          <p className="mt-4 rounded-md bg-red-50 p-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
            Access refused for that account.
          </p>
        ) : null}
        <form
          className="mt-6"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <button
            className="h-10 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground"
            type="submit"
          >
            Sign in with Google
          </button>
        </form>
      </Card>
    </main>
  );
}
