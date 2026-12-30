"use client";

import { useFormStatus } from "react-dom";
import { useI18n } from "@/lib/i18n/client";

export function SubmitButton({
  children,
  variant = "primary",
  className = "",
  confirmMessage,
}: {
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
  /** Ask before submitting (used for deletes). */
  confirmMessage?: string;
}) {
  const { pending } = useFormStatus();
  const { t } = useI18n();
  return (
    <button
      type="submit"
      className={`btn-${variant} ${className}`}
      disabled={pending}
      aria-disabled={pending}
      onClick={(e) => {
        if (confirmMessage && !window.confirm(confirmMessage)) e.preventDefault();
      }}
    >
      {pending ? t("common.saving") : children}
    </button>
  );
}
