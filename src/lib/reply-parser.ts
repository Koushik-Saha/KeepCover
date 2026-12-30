// Parses short replies like "8 work" or "2,5 escuela ayer" into hour entries.
// Pure and channel-agnostic: email replies use it now; SMS/WhatsApp replies
// can call the same function later. No database, no server-only imports.
import type { Category } from "./entry-validation";

export type ReplyCommand = "stop" | "start" | "help" | "status";

export type ParsedEntry = { hours: number; category: Category; date: string; source: string };

export type ParsedReply =
  | { kind: "command"; command: ReplyCommand }
  | { kind: "entries"; entries: ParsedEntry[]; unreadable: string[] }
  | { kind: "empty" };

export type ParseOptions = {
  /** "YYYY-MM-DD" in the app time zone. */
  today: string;
  /** Decides how "5/6" is read: en = month/day, es = day/month. */
  locale: "en" | "es";
};

/** Lowercase, strip accents and surrounding punctuation. */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

const COMMANDS: Record<ReplyCommand, string[]> = {
  stop: ["stop", "stopall", "unsubscribe", "cancel", "end", "quit", "parar", "para", "alto", "baja", "detener", "cancelar"],
  start: ["start", "unstop", "resume", "inicio", "iniciar", "empezar", "reanudar"],
  help: ["help", "info", "ayuda"],
  status: ["status", "total", "estado", "hours", "horas"],
};

// Prefixes after norm(); first match wins, checked longest-first.
const CATEGORY_WORDS: [string, Category][] = (
  [
    ["work", "work"], ["worked", "work"], ["working", "work"], ["job", "work"], ["shift", "work"], ["gig", "work"],
    ["trabaj", "work"], ["empleo", "work"], ["chamba", "work"], ["turno", "work"],
    ["volunt", "volunteering"], ["vol", "volunteering"],
    ["school", "education"], ["class", "education"], ["study", "education"], ["studied", "education"],
    ["train", "education"], ["college", "education"], ["ged", "education"], ["educat", "education"],
    ["escuela", "education"], ["clase", "education"], ["estudi", "education"], ["capacita", "education"], ["curso", "education"],
    ["care", "caregiving"], ["caring", "caregiving"], ["caregiv", "caregiving"], ["babysit", "caregiving"], ["cuid", "caregiving"],
    ["other", "other"], ["otro", "other"], ["otra", "other"],
  ] as [string, Category][]
).sort((a, b) => b[0].length - a[0].length);

const HOUR_UNITS = new Set(["h", "hr", "hrs", "hour", "hours", "hora", "horas"]);
const FILLER = new Set(["of", "de", "for", "para", "en", "at", "a", "i", "did", "the", "el", "la", "my", "mi", "on", "y", "and", "today's"]);

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0, dom: 0, domingo: 0,
  mon: 1, monday: 1, lun: 1, lunes: 1,
  tue: 2, tues: 2, tuesday: 2, mar: 2, martes: 2,
  wed: 3, wednesday: 3, mie: 3, miercoles: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, jue: 4, jueves: 4,
  fri: 5, friday: 5, vie: 5, viernes: 5,
  sat: 6, saturday: 6, sab: 6, sabado: 6,
};

function addDays(day: string, delta: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + delta * 86_400_000).toISOString().slice(0, 10);
}

/** Drop quoted history and signatures from an email reply. */
export function stripQuoted(text: string): string {
  const out: string[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (
      /^>/.test(line) ||
      /^on .+wrote:?$/i.test(line) ||
      /^el .+escribi[oó]:?$/i.test(line) ||
      /^-{2,}\s*(original message|mensaje original)/i.test(line) ||
      /^-- ?$/.test(line) ||
      /^_{5,}$/.test(line) ||
      /^(from|de|sent|enviado|to|para):\s/i.test(line) ||
      /^(sent from my|enviado desde)/i.test(line)
    ) {
      break;
    }
    out.push(line);
  }
  return out.join("\n").trim();
}

function parseHoursToken(tok: string): number | null {
  const m = /^(\d{1,2}(?:[.,]\d{1,2})?)(h|hr|hrs|hours?|horas?)?$/.exec(tok);
  if (!m) return null;
  return Number(m[1].replace(",", "."));
}

function parseDateToken(tok: string, opts: ParseOptions): string | null {
  if (tok === "today" || tok === "hoy") return opts.today;
  if (tok === "yesterday" || tok === "ayer") return addDays(opts.today, -1);
  if (tok === "anteayer") return addDays(opts.today, -2);
  if (tok in WEEKDAYS) {
    const todayDow = new Date(`${opts.today}T00:00:00Z`).getUTCDay();
    return addDays(opts.today, -((todayDow - WEEKDAYS[tok] + 7) % 7));
  }
  const m = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/.exec(tok);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  // en: month/day, es: day/month — unless the numbers only fit one way.
  let [month, day] = opts.locale === "es" ? [b, a] : [a, b];
  if (month > 12 && day <= 12) [month, day] = [day, month];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : Number(opts.today.slice(0, 4));
  const iso = (y: number) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  if (!m[3] && iso(year) > opts.today) year -= 1; // "12/30" in early January = last year
  const out = iso(year);
  const d = new Date(`${out}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== out) return null;
  return out;
}

function categoryOf(tok: string): Category | null {
  for (const [prefix, cat] of CATEGORY_WORDS) {
    if (prefix.length <= 3 ? tok === prefix : tok.startsWith(prefix)) return cat;
  }
  return null;
}

function commandOf(text: string): ReplyCommand | null {
  const words = text.split(/\s+/).map(norm).filter(Boolean);
  if (words.length === 0 || words.length > 2) return null;
  const joined = words.join("");
  for (const [cmd, list] of Object.entries(COMMANDS) as [ReplyCommand, string[]][]) {
    if (list.includes(joined) || (words.length === 1 && list.includes(words[0]))) return cmd;
  }
  return null;
}

type Group = { hours?: number; category?: Category; date?: string; tokens: string[] };

export function parseReply(text: string, opts: ParseOptions): ParsedReply {
  const body = stripQuoted(text);
  if (!body) return { kind: "empty" };

  const firstLine = body.split("\n")[0];
  const cmd = commandOf(firstLine);
  if (cmd) return { kind: "command", command: cmd };

  // Segments: lines, ";" or ", " followed by a number ("8 work, 2 school").
  const segments = body
    .split(/\n|;|,\s+(?=\d)/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10);

  const entries: ParsedEntry[] = [];
  const unreadable: string[] = [];

  for (const segment of segments) {
    const tokens = segment.split(/\s+/).map(norm).filter(Boolean);
    const groups: Group[] = [];
    let cur: Group = { tokens: [] };
    let segmentDate: string | undefined;

    for (const tok of tokens) {
      const h = parseHoursToken(tok);
      const date = h === null ? parseDateToken(tok, opts) : null;
      const cat = h === null && !date ? categoryOf(tok) : null;
      if (h !== null) {
        if (cur.hours !== undefined) {
          groups.push(cur);
          cur = { tokens: [] };
        }
        cur.hours = h;
      } else if (date) {
        cur.date = date;
        segmentDate = date;
      } else if (cat) {
        if (cur.category) {
          groups.push(cur);
          cur = { tokens: [] };
        }
        cur.category = cat;
      } else if (!HOUR_UNITS.has(tok) && !FILLER.has(tok)) {
        cur.tokens.push(tok);
      }
    }
    groups.push(cur);

    const usable = groups.filter((g) => g.hours !== undefined || g.category);
    if (usable.length === 0) continue; // chit-chat like "thanks!" — ignore
    for (const g of usable) {
      if (g.hours === undefined || !g.category) {
        unreadable.push(segment);
        continue;
      }
      entries.push({ hours: g.hours, category: g.category, date: g.date ?? segmentDate ?? opts.today, source: segment });
    }
  }

  if (entries.length === 0 && unreadable.length === 0) return { kind: "empty" };
  return { kind: "entries", entries, unreadable: [...new Set(unreadable)] };
}
