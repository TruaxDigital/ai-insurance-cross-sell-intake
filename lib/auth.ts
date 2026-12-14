import "server-only";
import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { getServerSession } from "next-auth";

// Google Workspace SSO, restricted to the staff domain (default getcertain.ca).
export const ALLOWED_DOMAIN = (process.env.ALLOWED_EMAIL_DOMAIN || "getcertain.ca").toLowerCase();

export function isAllowedEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith("@" + ALLOWED_DOMAIN);
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      // "hd" only pre-filters the Google account picker. The signIn callback enforces it.
      authorization: { params: { hd: ALLOWED_DOMAIN, prompt: "select_account" } },
    }),
  ],
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/signin", error: "/signin" },
  callbacks: {
    async signIn({ profile }) {
      const p = profile as { email?: string; email_verified?: boolean; hd?: string } | undefined;
      return !!p && p.email_verified === true && p.hd === ALLOWED_DOMAIN && isAllowedEmail(p.email);
    },
  },
};

export async function getStaffSession() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email || !isAllowedEmail(session.user.email)) return null;
  return session;
}
