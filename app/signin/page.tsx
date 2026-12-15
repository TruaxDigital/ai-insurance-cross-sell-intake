import { redirect } from "next/navigation";
import { getStaffSession, ALLOWED_DOMAIN } from "@/lib/auth";
import { SignInButton } from "./SignInButton";

export const dynamic = "force-dynamic";

export default async function SignIn({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getStaffSession()) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="signin">
      <div className="panel">
        <img src="/logo-black.svg" alt="Ai Insurance Organization" width={148} height={48} />
        <h1>Cross-sell intake</h1>
        <p>Sign in with your {ALLOWED_DOMAIN} Google account.</p>
        {error && (
          <p className="banner bad" role="alert" style={{ textAlign: "left" }}>
            {error === "AccessDenied"
              ? `That account isn't on ${ALLOWED_DOMAIN}. Use your work account.`
              : "Sign-in didn't complete. Try again."}
          </p>
        )}
        <SignInButton />
      </div>
    </main>
  );
}
