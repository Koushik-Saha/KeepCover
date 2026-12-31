// Next.js calls onRequestError for every uncaught server error (pages, server
// actions, route handlers). We store a scrubbed copy for the admin Error log.
import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureAdmins } = await import("@/lib/bootstrap");
    await ensureAdmins();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  // The positive check lets Next leave the Node-only logger out of edge bundles.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { logError } = await import("@/lib/error-log");
    await logError({
      source: "server",
      where: `${request.method} ${request.path.split("?")[0]} (${context.routeType})`,
      error: err,
      digest: (err as { digest?: string }).digest,
    });
  }
};
