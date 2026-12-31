/**
 * Demo data: 1 organization, 1 navigator, 1 admin, 5 members with hour
 * entries for this month and last month. Safe to re-run: demo accounts are
 * deleted and recreated each time.
 *
 * All demo emails use the reserved example.com domain. In local dev
 * (EMAIL_TRANSPORT=console) you can sign in as any of them — the magic link is
 * printed in the server log.
 */
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { PrismaClient, type HourCategory, type Language } from "@prisma/client";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { addMonths, dayToDate, daysInMonth, lastDayOfMonth, todayISO } from "../src/lib/dates";
import { DEFAULT_REQUIRED_HOURS, computePace } from "../src/lib/pace";

const prisma = new PrismaClient();

const ORG_ID = "demo_org_riverside";
const ORG_B_ID = "demo_org_eastside";
const NAVIGATOR_EMAIL = "navigator@example.com";
const NAVIGATOR_B_EMAIL = "navigator.eastside@example.com";
const ADMIN_EMAIL = "admin@example.com";

type MemberSpec = {
  /** Defaults to the Riverside demo org. */
  org?: "eastside";
  email: string;
  name: string;
  state: string;
  weekly: number;
  language: Language;
  phone?: string;
  shares: boolean;
  /** Entries: every `everyDays` days, `hours` each, in `category`. */
  pattern: { category: HourCategory; hours: number; everyDays: number; offset: number; note?: string }[];
  lastMonthSubmitted: boolean;
  exemption?: { type: "caregiving" | "student" | "pregnancy" | "medical" | "other"; status: "claimed" | "documented"; note?: string };
  proofOnFirst?: boolean;
};

const MEMBERS: MemberSpec[] = [
  {
    email: "maria.demo@example.com",
    name: "Maria Lopez",
    state: "GA",
    weekly: 18,
    language: "en",
    phone: "5555550101",
    shares: true,
    pattern: [{ category: "work", hours: 5, everyDays: 2, offset: 0, note: "Shift at Corner Market" }],
    lastMonthSubmitted: true,
    proofOnFirst: true,
  },
  {
    email: "jose.demo@example.com",
    name: "José Ramírez",
    state: "AZ",
    weekly: 5,
    language: "es",
    phone: "5555550102",
    shares: true,
    pattern: [{ category: "volunteering", hours: 3, everyDays: 7, offset: 2, note: "Banco de comida" }],
    lastMonthSubmitted: false,
  },
  {
    email: "aisha.demo@example.com",
    name: "Aisha Johnson",
    state: "OH",
    weekly: 22,
    language: "en",
    shares: true,
    pattern: [
      { category: "education", hours: 3, everyDays: 2, offset: 0, note: "Community college class" },
      { category: "work", hours: 4, everyDays: 3, offset: 1, note: "Part-time job" },
    ],
    lastMonthSubmitted: true,
  },
  {
    email: "tom.demo@example.com",
    name: "Tom Becker",
    state: "KY",
    weekly: 8,
    language: "en",
    shares: true,
    pattern: [{ category: "caregiving", hours: 4, everyDays: 4, offset: 1, note: "Caring for my mom" }],
    lastMonthSubmitted: false,
    exemption: { type: "caregiving", status: "documented", note: "Asked caseworker about exemption" },
  },
  {
    email: "linh.demo@example.com",
    name: "Linh Nguyen",
    state: "LA",
    weekly: 15,
    language: "en",
    shares: false,
    pattern: [
      { category: "work", hours: 6, everyDays: 3, offset: 0 },
      { category: "other", hours: 2, everyDays: 10, offset: 4, note: "Job search workshop" },
    ],
    lastMonthSubmitted: false,
  },
  // Second demo org, used to prove navigators can't see across organizations.
  {
    org: "eastside",
    email: "carmen.demo@example.com",
    name: "Carmen Díaz",
    state: "TX",
    weekly: 6,
    language: "es",
    shares: true,
    pattern: [{ category: "work", hours: 4, everyDays: 5, offset: 1, note: "Turno en la tienda" }],
    lastMonthSubmitted: false,
    proofOnFirst: true,
  },
  {
    org: "eastside",
    email: "devon.demo@example.com",
    name: "Devon Price",
    state: "MI",
    weekly: 20,
    language: "en",
    shares: true,
    pattern: [{ category: "volunteering", hours: 6, everyDays: 2, offset: 0, note: "Food bank shift" }],
    lastMonthSubmitted: true,
  },
];

// --- tiny PNG writer so the demo has a real proof file to open ---
function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function demoPng(width = 240, height = 140): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const line = y > 20 && y % 18 < 3 && x > 20 && x < width - 20; // fake "text lines"
      const header = y < 16;
      const [r, g, b] = header ? [11, 86, 66] : line ? [140, 150, 145] : [250, 252, 251];
      row.set([r, g, b], 1 + x * 3);
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A one-page sample "letter" PDF so the demo exemption has a real document. */
async function demoLetterPdf(name: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([612, 792]);
  const lines = [
    "SAMPLE DOCUMENT - DEMO DATA ONLY",
    "",
    "To whom it may concern:",
    `${name} is the primary caregiver for a family member`,
    "who needs daily help at home.",
    "",
    "- Demo Home Care Agency",
  ];
  lines.forEach((l, i) => page.drawText(l, { x: 72, y: 700 - i * 22, size: 14, font, color: rgb(0.1, 0.1, 0.1) }));
  return pdf.save();
}

function entriesFor(spec: MemberSpec, month: string, upToDay: number) {
  const out: { date: Date; hours: number; category: HourCategory; note: string | null }[] = [];
  for (const p of spec.pattern) {
    for (let day = 1 + p.offset; day <= upToDay; day += p.everyDays) {
      const d = `${month}-${String(day).padStart(2, "0")}`;
      out.push({ date: dayToDate(d), hours: p.hours, category: p.category, note: p.note ?? null });
    }
  }
  return out;
}

async function main() {
  const today = todayISO();
  const thisMonth = today.slice(0, 7);
  const lastMonth = addMonths(thisMonth, -1);
  const todayDay = Number(today.slice(8, 10));
  const uploadDir = path.resolve(process.env.UPLOAD_DIR || "./uploads");

  const demoEmails = [NAVIGATOR_EMAIL, NAVIGATOR_B_EMAIL, ADMIN_EMAIL, ...MEMBERS.map((m) => m.email)];
  const old = await prisma.user.findMany({ where: { email: { in: demoEmails } }, select: { id: true } });
  for (const u of old) await rm(path.join(uploadDir, u.id), { recursive: true, force: true });
  await prisma.user.deleteMany({ where: { email: { in: demoEmails } } });
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: [ORG_ID, ORG_B_ID] } } });

  // Fixed join codes so the demo flyer links stay the same: /j/RVRSD7 and /j/EASTF8.
  const org = await prisma.organization.upsert({
    where: { id: ORG_ID },
    update: { joinCode: "RVRSD7" },
    create: {
      id: ORG_ID,
      name: "Riverside Community Clinic (Demo)",
      type: "clinic",
      contactEmail: "help@example.com",
      joinCode: "RVRSD7",
    },
  });
  const orgB = await prisma.organization.upsert({
    where: { id: ORG_B_ID },
    update: { joinCode: "EASTF8" },
    create: {
      id: ORG_B_ID,
      name: "Eastside Food Bank (Demo)",
      type: "food_bank",
      contactEmail: "eastside@example.com",
      joinCode: "EASTF8",
    },
  });

  const now = new Date();
  const navigator = await prisma.user.create({
    data: {
      email: NAVIGATOR_EMAIL,
      name: "Sam Navigator",
      emailVerified: now,
      role: "navigator",
      remindersEnabled: false,
      membership: { create: { organizationId: org.id, joinedVia: "admin" } },
    },
  });
  await prisma.user.create({
    data: {
      email: NAVIGATOR_B_EMAIL,
      name: "Eastside Navigator",
      emailVerified: now,
      role: "navigator",
      remindersEnabled: false,
      membership: { create: { organizationId: orgB.id, joinedVia: "admin" } },
    },
  });
  await prisma.user.create({
    data: {
      email: ADMIN_EMAIL,
      emailVerified: now,
      role: "admin",
      remindersEnabled: false,
      membership: { create: { organizationId: org.id } },
    },
  });

  for (const spec of MEMBERS) {
    const memberOrg = spec.org === "eastside" ? orgB : org;
    const user = await prisma.user.create({
      data: {
        email: spec.email,
        emailVerified: now,
        name: spec.name,
        state: spec.state,
        usualWeeklyHours: spec.weekly,
        monthlyTarget: DEFAULT_REQUIRED_HOURS,
        onboardedAt: now,
        phone: spec.phone ?? null,
        preferredLanguage: spec.language,
        role: "member",
        membership: { create: { organizationId: memberOrg.id } },
      },
    });

    const current = entriesFor(spec, thisMonth, todayDay);
    const previous = entriesFor(spec, lastMonth, daysInMonth(lastMonth));

    let proofKey: string | null = null;
    if (spec.proofOnFirst && current.length > 0) {
      proofKey = `${user.id}/${randomUUID()}.png`;
      await mkdir(path.join(uploadDir, user.id), { recursive: true });
      await writeFile(path.join(uploadDir, proofKey), demoPng());
    }

    await prisma.hourEntry.createMany({
      data: [...previous, ...current].map((e, i) => ({
        ...e,
        userId: user.id,
        proofFileUrl: i === previous.length ? proofKey : null,
      })),
    });

    for (const [month, entries, submitted] of [
      [lastMonth, previous, spec.lastMonthSubmitted],
      [thisMonth, current, false],
    ] as const) {
      const total = entries.reduce((s, e) => s + e.hours, 0);
      const pace = computePace({ hours: total, required: DEFAULT_REQUIRED_HOURS, month, today });
      await prisma.deadline.create({
        data: {
          userId: user.id,
          month,
          requiredHours: DEFAULT_REQUIRED_HOURS,
          dueDate: lastDayOfMonth(month),
          status: submitted ? "submitted" : pace.status,
          submittedAt: submitted ? now : null,
        },
      });
    }

    if (spec.shares) {
      await prisma.consentRecord.create({
        data: { userId: user.id, organizationId: memberOrg.id, navigatorAccessGranted: true, grantedAt: now },
      });
    }
    if (spec.exemption) {
      let documentUrl: string | null = null;
      if (spec.exemption.status === "documented") {
        documentUrl = `${user.id}/${randomUUID()}.pdf`;
        await mkdir(path.join(uploadDir, user.id), { recursive: true });
        await writeFile(path.join(uploadDir, documentUrl), await demoLetterPdf(spec.name));
      }
      await prisma.exemption.create({ data: { userId: user.id, ...spec.exemption, documentUrl } });
    }
    if (spec.email.startsWith("jose")) {
      // Behind pace, Spanish, one nudge already this week, a text-message
      // preference (log mode) and a trusted helper: the reminder demo member.
      const sentAt = new Date(Date.now() - 3 * 86_400_000);
      await prisma.reminderLog.create({
        data: {
          userId: user.id,
          channel: "email",
          type: "nudge",
          status: "logged",
          provider: "console",
          month: thisMonth,
          eventKey: `${thisMonth}:nudge:${sentAt.toISOString().slice(0, 10)}`,
          toMasked: "j***@example.com",
          subject: "KeepCover (demo)",
          sentAt,
        },
      });
      await prisma.user.update({ where: { id: user.id }, data: { smsRemindersEnabled: true } });
      await prisma.trustedHelper.create({
        data: {
          userId: user.id,
          name: "Ana Ramírez",
          email: "ana.helper.demo@example.com",
          language: "es",
          memberLabel: "José",
          consentGivenAt: now,
        },
      });
    }

    if (spec.email.startsWith("tom") && todayDay > 1) {
      // One entry a navigator logged for Tom after a phone call.
      const day = `${thisMonth}-${String(todayDay - 1).padStart(2, "0")}`;
      await prisma.hourEntry.create({
        data: { userId: user.id, date: dayToDate(day), hours: 2, category: "caregiving", note: "Told navigator by phone", enteredById: navigator.id },
      });
      current.push({ date: dayToDate(day), hours: 2, category: "caregiving", note: null });
    }

    const total = current.reduce((s, e) => s + e.hours, 0);
    console.log(`  member ${spec.email.padEnd(26)} ${String(total).padStart(4)} hrs this month`);
  }

  console.log(
    `\nSeeded orgs "${org.name}" (/j/RVRSD7, navigator ${NAVIGATOR_EMAIL}) and "${orgB.name}" (/j/EASTF8, navigator ${NAVIGATOR_B_EMAIL}), admin ${ADMIN_EMAIL}, ${MEMBERS.length} members.`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
