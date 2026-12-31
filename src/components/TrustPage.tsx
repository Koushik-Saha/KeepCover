import { BulletList, Section } from "@/components/Prose";
import { PublicAnalytics } from "@/components/PublicAnalytics";
import { env } from "@/lib/env";
import type { Translator } from "@/lib/i18n/translate";

export type TrustSection = { title: string; body?: string; list?: string; after?: string };

/** Plain-language summary first, then the full text. */
export function TrustPage({
  t,
  title,
  intro,
  plain,
  sections,
}: {
  t: Translator;
  title: string;
  intro?: string;
  plain?: string;
  sections: TrustSection[];
}) {
  const contact = env.contactEmail;
  return (
    <div className="space-y-5">
      <PublicAnalytics />
      <header>
        <h1>{title}</h1>
        <p className="mt-1 text-ink-muted">{t("trust.updated", { date: t("trust.updatedDate") })}</p>
        {intro ? <p className="mt-3 text-lg">{intro}</p> : null}
      </header>
      {plain ? (
        <section className="card border-l-8 border-brand-700" aria-labelledby="plain-h">
          <h2 id="plain-h">{t("trust.plainTitle")}</h2>
          <BulletList text={plain} className="mt-3 text-lg" />
        </section>
      ) : null}
      <article className="card space-y-6" aria-labelledby={plain ? "full-h" : undefined}>
        {plain ? <h2 id="full-h">{t("trust.fullTitle")}</h2> : null}
        {sections.map((s, i) => (
          <Section key={s.title} id={`s${i + 1}`} title={s.title} level={plain ? 3 : 2}>
            {s.body ? <p className="text-lg">{s.body}</p> : null}
            {s.list ? <BulletList text={s.list} className="text-lg" /> : null}
            {s.after ? <p className="text-lg font-semibold">{s.after}</p> : null}
          </Section>
        ))}
        <p className="text-lg">
          {contact ? (
            <>
              {t("trust.contactLine")}{" "}
              <a href={`mailto:${contact}`} className="break-all font-semibold underline">
                {contact}
              </a>
            </>
          ) : (
            t("trust.contactFallback")
          )}
        </p>
      </article>
    </div>
  );
}
