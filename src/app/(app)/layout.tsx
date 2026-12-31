import { redirect } from "next/navigation";
import { BottomNav } from "@/components/BottomNav";
import { OfflineSync } from "@/components/OfflineSync";
import { requireUser } from "@/lib/session";

// Signed-in pages are private: keep them out of search engines.
export const metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (user.role === "member" && !user.onboardedAt) redirect("/onboarding");
  return (
    <>
      {user.role === "member" ? <OfflineSync userId={user.id} /> : null}
      {children}
      <BottomNav role={user.role} />
    </>
  );
}
