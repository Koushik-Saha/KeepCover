import "server-only";
import type { NextAuthOptions } from "next-auth";
import EmailProvider from "next-auth/providers/email";
import { PrismaAdapter } from "@next-auth/prisma-adapter";
import { cookies } from "next/headers";
import type { Language, Role } from "@prisma/client";
import { prisma } from "@/lib/db";
import { renderEmail, sendEmail } from "@/lib/email";
import { rateLimit } from "@/lib/rate-limit";
import { isValidEmail } from "@/lib/validation";
import { getMessages, isLocale, LOCALE_COOKIE, type Locale } from "@/lib/i18n/config";
import { createTranslator } from "@/lib/i18n/translate";

const ONE_DAY = 24 * 60 * 60;

async function cookieLocale(): Promise<Locale | null> {
  try {
    const value = (await cookies()).get(LOCALE_COOKIE)?.value;
    return isLocale(value) ? value : null;
  } catch {
    return null; // not in a request scope
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}


export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  session: { strategy: "database", maxAge: 30 * ONE_DAY, updateAge: ONE_DAY },
  pages: {
    signIn: "/login",
    verifyRequest: "/login/check-email",
    error: "/login",
  },
  providers: [
    EmailProvider({
      maxAge: ONE_DAY,
      normalizeIdentifier(identifier) {
        return normalizeEmail(identifier);
      },
      async sendVerificationRequest({ identifier, url }) {
        if (!isValidEmail(identifier)) throw new Error("Invalid email");
        // Protect the free email quota and stop inbox flooding.
        if (!rateLimit(`magic:${identifier}`, 3, 10 * 60 * 1000)) {
          throw new Error("Too many sign-in emails requested");
        }
        const existing = await prisma.user.findUnique({
          where: { email: identifier },
          select: { preferredLanguage: true },
        });
        const locale: Locale = existing?.preferredLanguage ?? (await cookieLocale()) ?? "en";
        const t = createTranslator(getMessages(locale));
        const { html, text } = renderEmail({
          lang: locale,
          heading: t("email.magicSubject"),
          paragraphs: [t("email.magicIntro")],
          ctaLabel: t("email.magicButton"),
          ctaUrl: url,
          footer: [t("email.magicExpires"), t("email.magicIgnore"), t("footer.disclaimer")],
        });
        await sendEmail({ to: identifier, subject: t("email.magicSubject"), html, text });
      },
    }),
  ],
  callbacks: {
    async session({ session, user }) {
      const u = user as typeof user & { role: Role; preferredLanguage: Language };
      session.user = {
        id: u.id,
        email: u.email,
        role: u.role,
        preferredLanguage: u.preferredLanguage,
      };
      return session;
    },
  },
  events: {
    // New accounts start in the language they were browsing in.
    async createUser({ user }) {
      const locale = await cookieLocale();
      if (locale && locale !== "en") {
        await prisma.user.update({ where: { id: user.id }, data: { preferredLanguage: locale } });
      }
    },
  },
};
