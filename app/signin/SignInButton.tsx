"use client";
import { signIn } from "next-auth/react";

export function SignInButton() {
  return (
    <button type="button" className="btn btn-primary" onClick={() => signIn("google", { callbackUrl: "/" })}>
      Continue with Google
    </button>
  );
}
