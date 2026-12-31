"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { describedBy, Field } from "@/components/Field";
import { useI18n } from "@/lib/i18n/client";
import { isValidEmail } from "@/lib/validation";

export function LoginForm({ serverError, callbackUrl = "/dashboard" }: { serverError: string | null; callbackUrl?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(serverError);
  const [sending, setSending] = useState(false);
  // Until the page's JavaScript is running, a tap would do a plain form submit
  // (and put the email in the URL). Keep the button off until we're ready.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = email.trim().toLowerCase();
    if (!isValidEmail(value)) {
      setError(t("login.invalidEmail"));
      return;
    }
    setSending(true);
    setError(null);
    try {
      const res = await signIn("email", { email: value, redirect: false, callbackUrl });
      if (!res || res.error) {
        setError(t("login.errors.EmailSignin"));
        setSending(false);
        return;
      }
      router.push("/login/check-email");
    } catch {
      setError(t("login.errors.default"));
      setSending(false);
    }
  }

  const hint = t("login.emailHint");
  return (
    <form onSubmit={onSubmit} method="post" noValidate className="mt-5">
      <Field id="email" label={t("login.emailLabel")} hint={hint} error={error ?? undefined}>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          className="input"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={describedBy("email", hint, error ?? undefined)}
        />
      </Field>
      <button type="submit" className="btn-primary w-full" disabled={sending || !ready}>
        {sending ? t("login.sending") : t("login.submit")}
      </button>
    </form>
  );
}
