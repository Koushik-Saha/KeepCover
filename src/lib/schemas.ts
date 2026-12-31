import "server-only";
import { z } from "zod";
import { ExemptionType, OrgType, Role } from "@prisma/client";
import { isMonthKey } from "./dates";
import { locales } from "./i18n/config";
import { STATE_CODES } from "./state-rules";
import { normalizePhone } from "./validation";

/**
 * Input validation for every server action and API route. Each request is
 * checked against one of these schemas before anything touches the database.
 * Business rules shared with the browser (hour entries, pilot form) live in
 * their own pure modules and run after the schema check.
 */

// ---------- building blocks ----------

/** Text from a form field: trimmed, cut to `max` characters (inputs also carry maxLength). */
export const text = (max: number) =>
  z
    .string()
    .default("")
    .transform((s) => s.trim().replace(/\s+/g, " ").slice(0, max));
/** Same, but multi-line text keeps its line breaks. */
export const longText = (max: number) =>
  z
    .string()
    .default("")
    .transform((s) => s.trim().slice(0, max));
/** Optional text: empty becomes null. */
export const optionalText = (max: number) => text(max).transform((s) => s || null);

/** Database ids (cuid). Anything else is rejected outright. */
export const dbId = z.string().regex(/^[a-z0-9_]{8,40}$/, "id");
export const optionalDbId = z.union([z.literal(""), dbId]).default("");

export const email = z
  .string()
  .default("")
  .transform((s) => s.trim().toLowerCase())
  .pipe(z.string().max(254).email("email"));

export const phone = z
  .string()
  .default("")
  .transform((s, ctx) => {
    const raw = s.trim();
    if (!raw) return null;
    const n = normalizePhone(raw);
    if (!n) ctx.addIssue({ code: "custom", message: "phone" });
    return n;
  });

/** A checkbox is "on" when ticked and missing otherwise. */
export const checkbox = z
  .string()
  .optional()
  .transform((v) => v === "on");
/** Hidden "1"/"0" flags. */
export const flag = z
  .string()
  .optional()
  .transform((v) => v === "1");

/** Renewal month 1-12 from a select; "" (don't know) becomes null. */
export const renewalMonth = z
  .string()
  .default("")
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 12) ctx.addIssue({ code: "custom", message: "renewalMonth" });
    return n;
  });

export const stateCode = z.enum(STATE_CODES as [string, ...string[]], { message: "state" });
export const locale = z.enum(locales);
export const monthKey = z.string().refine((v) => isMonthKey(v), "month");

/** Hours per week typed by a person ("12", "7,5"). Empty → null. */
export const weeklyHours = z
  .string()
  .default("")
  .transform((s, ctx) => {
    const raw = s.trim().replace(",", ".");
    if (raw === "") return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 100) ctx.addIssue({ code: "custom", message: "weekly" });
    return n;
  });

/** An optional file field: a non-empty File, or null when nothing was chosen. */
export const uploadFile = z
  .custom<File | string>((v) => typeof v === "string" || v instanceof File)
  .optional()
  .transform((v) => (v instanceof File && v.size > 0 ? v : null));

// ---------- FormData → object ----------

/**
 * Turn FormData into a plain object for a schema. Repeated keys listed in
 * `arrays` become string arrays; every other key keeps its last value.
 */
export function formObject(form: FormData, arrays: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(form.keys())) {
    if (key.startsWith("$ACTION")) continue; // Next.js internals
    const all = form.getAll(key);
    out[key] = arrays.includes(key) ? all.filter((v): v is string => typeof v === "string") : all.at(-1);
  }
  for (const key of arrays) out[key] ??= [];
  return out;
}

export type Parsed<T> = { ok: true; data: T } | { ok: false; field: string; code: string };

/** Validate a form against a schema; on failure, report the first bad field and its message. */
export function parseForm<S extends z.ZodTypeAny>(schema: S, form: FormData, arrays: string[] = []): Parsed<z.output<S>> {
  return check(schema, formObject(form, arrays));
}

export function check<S extends z.ZodTypeAny>(schema: S, input: unknown): Parsed<z.output<S>> {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const issue = r.error.issues[0];
  return { ok: false, field: String(issue?.path[0] ?? "form"), code: issue?.message ?? "invalid" };
}

/** URL query parameters → object (last value wins). */
export function queryObject(url: string | URL): Record<string, string> {
  return Object.fromEntries(new URL(url).searchParams.entries());
}

// ---------- schemas, by feature ----------

export const schemas = {
  setLocale: z.object({ locale }),

  onboarding: z.object({
    state: stateCode,
    name: text(100),
    weeklyHours: weeklyHours.refine((v) => v !== null, "hours"),
    incomePath: flag,
    renewalMonth,
    exemptions: z.array(z.string()).max(20).transform((xs) => xs.filter((x): x is ExemptionType => x in ExemptionType)),
  }),

  settings: z.object({
    phone,
    language: z.union([locale, z.literal("")]).default(""),
    name: text(100),
    state: z.union([stateCode, z.literal("")]).default(""),
    weeklyHours,
    incomePath: flag,
    renewalMonth,
  }),
  joinOrg: z.object({ organizationId: optionalDbId }),
  consent: z.object({ grant: flag }),
  deleteAccount: z.object({ confirm: z.literal("DELETE") }),
  reminders: z.object({ reminders: checkbox, sms: checkbox }),
  addHelper: z.object({
    helperName: text(60).refine(Boolean, "name"),
    helperEmail: email,
    memberLabel: text(60).refine(Boolean, "memberLabel"),
    helperLanguage: z.union([locale, z.literal("")]).default(""),
    helperConsent: checkbox.refine(Boolean, "consent"),
  }),

  exemptionAdd: z.object({
    type: z.nativeEnum(ExemptionType),
    note: longText(280),
    document: uploadFile,
  }),
  exemptionDoc: z.object({ id: dbId, document: uploadFile }),
  exemptionSent: z.object({ id: dbId, sent: flag }),
  idOnly: z.object({ id: dbId }),

  submitted: z.object({ month: monthKey, submitted: flag }),

  /** Raw shape of an hour entry; the rules (dates, 0.25 steps, 24h/day) are in entry-validation.ts. */
  entry: z.object({
    date: z.string().max(10).default(""),
    hours: z.string().max(8).default(""),
    category: z.string().max(20).default(""),
    note: z.string().max(400).default(""),
    clientId: z.union([z.literal(""), z.string().regex(/^[A-Za-z0-9_-]{8,64}$/)]).default(""),
    proof: uploadFile,
    removeProof: checkbox,
  }),

  navigatorMember: z.object({ memberId: dbId }),
  rotateJoinLink: z.object({ confirm: z.literal("NEW") }),
  joinCode: z.object({ code: z.string().max(16).default(""), share: flag }),

  createOrg: z.object({
    name: text(120).refine(Boolean, "name"),
    type: z.nativeEnum(OrgType, { message: "type" }),
    contactEmail: email,
  }),
  updateUser: z.object({
    userId: dbId,
    role: z.nativeEnum(Role),
    organizationId: optionalDbId,
    q: text(254),
  }),
  inviteNavigator: z.object({
    email,
    organizationId: dbId,
  }),
  userIdOnly: z.object({ userId: dbId }),
  deleteUser: z.object({ userId: dbId, confirm: z.string().max(254).default("").transform((s) => s.trim().toLowerCase()), q: text(254) }),
  pilotStatus: z.object({ id: dbId, status: z.enum(["new", "contacted", "approved", "declined"]) }),

  // ---------- API routes ----------
  packetQuery: z.object({ month: z.string().optional(), member: dbId.optional() }),
  exportQuery: z.object({ type: z.enum(["summary", "members"]).default("summary") }),
  flyerQuery: z.object({ lang: z.union([locale, z.literal("")]).default("") }),
  cronQuery: z.object({
    dryRun: flag,
    email: z.string().max(254).email().optional(),
    now: z.string().datetime({ offset: true }).optional(),
  }),
  stopQuery: z.object({ k: z.string().max(200).regex(/^[A-Za-z0-9._-]+$/) }),
  inboundEmail: z.object({
    from: z.string().max(320),
    to: z.string().max(320),
    messageId: z.string().max(998),
    text: z.string().max(64 * 1024),
    autoSubmitted: z.boolean().optional(),
  }),
  fileKey: z.string().max(120),
  clientError: z.object({
    message: z.string().max(500),
    digest: z.string().max(64).optional(),
    path: z.string().max(200).optional(),
  }),
};
