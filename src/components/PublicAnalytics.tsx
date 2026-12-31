import { headers } from "next/headers";
import { env } from "@/lib/env";

/**
 * Optional self-hosted Plausible (cookieless, no personal data). Off unless
 * PLAUSIBLE_SRC and PLAUSIBLE_DOMAIN are set. Rendered only on public pages,
 * never on signed-in pages (their URLs can contain member ids).
 */
export async function PublicAnalytics() {
  const p = env.plausible;
  if (!p) return null;
  // The CSP only allows scripts that carry this request's nonce (see middleware).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <script defer data-domain={p.domain} src={p.src} nonce={nonce} />;
}
