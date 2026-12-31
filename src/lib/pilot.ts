// Pilot request validation (zod). Pure, shared by the server action and tests.
import { z } from "zod";
import { STATE_CODES } from "./state-rules";
import { isValidEmail, normalizePhone } from "./validation";

import { ORG_TYPES, PILOT_FIELDS, SIZES, type PilotField, type PilotValues } from "./pilot-fields";
export { ORG_TYPES, PILOT_FIELDS, SIZES, type PilotField, type PilotValues } from "./pilot-fields";

export type PilotInput = {
  orgName: string;
  orgType: (typeof ORG_TYPES)[number];
  city: string;
  state: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string | null;
  membersServed: (typeof SIZES)[number];
  message: string | null;
};

const clean = (max: number) =>
  z
    .string()
    .default("")
    .transform((v) => v.replace(/\s+/g, " ").trim().slice(0, max));

/** The pilot form as a zod schema. Each issue's path is the form field that failed. */
export const pilotSchema = z.object({
  orgName: clean(120).pipe(z.string().min(2)),
  orgType: z.enum(ORG_TYPES),
  city: clean(80).pipe(z.string().min(2)),
  state: z.enum(STATE_CODES as [string, ...string[]]),
  contactName: clean(100).pipe(z.string().min(2)),
  contactEmail: z
    .string()
    .default("")
    .transform((v) => v.trim().toLowerCase())
    .refine(isValidEmail),
  contactPhone: z
    .string()
    .default("")
    .transform((v, ctx) => {
      if (!v.trim()) return null;
      const n = normalizePhone(v);
      if (!n) ctx.addIssue({ code: "custom" });
      return n;
    }),
  membersServed: z.enum(SIZES),
  message: z
    .string()
    .default("")
    .transform((v) => v.trim())
    .pipe(z.string().max(1000))
    .transform((v) => v || null),
});

export function readPilot(form: FormData): PilotValues {
  return Object.fromEntries(PILOT_FIELDS.map((f) => [f, String(form.get(f) ?? "").slice(0, f === "message" ? 1100 : 300)])) as PilotValues;
}

export function validatePilot(v: PilotValues): { ok: true; data: PilotInput } | { ok: false; errors: Partial<Record<PilotField, true>> } {
  const r = pilotSchema.safeParse(v);
  if (r.success) return { ok: true, data: r.data };
  const errors: Partial<Record<PilotField, true>> = {};
  for (const issue of r.error.issues) errors[issue.path[0] as PilotField] = true;
  return { ok: false, errors };
}
