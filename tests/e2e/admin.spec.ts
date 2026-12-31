import { expect, test } from "@playwright/test";
import { signIn, unique } from "./helpers";

/**
 * Admin panel: the ADMIN_EMAILS account is created on start, sees the
 * overview numbers and the error log, and can delete an account for a
 * deletion request that came by email.
 */
test("admin: bootstrap → overview → error log → delete an account on request", async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  const member = await (await browser.newContext()).newPage();
  const memberEmail = unique("e2e.delete");

  // A member signs up (so there is someone to delete)
  await signIn(member, memberEmail);
  await member.waitForURL("**/onboarding");

  // Admin from ADMIN_EMAILS (not in the seed) signs in → admin panel
  await signIn(admin, "boot.admin@example.com");
  await admin.waitForURL("**/admin");
  for (const key of ["members", "orgs", "pilotsNew", "reminders7", "errors24"]) {
    await expect(admin.locator(`dd[data-stat="${key}"]`).first()).toHaveText(/^\d[\d,.]*$/);
  }
  expect(Number(await admin.locator('dd[data-stat="members"]').first().textContent())).toBeGreaterThanOrEqual(5);

  // A browser error is recorded, scrubbed of personal data, and listed
  const marker = `E2E boom ${Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 8)}`; // no digits: long numbers are scrubbed
  const res = await member.request.post("/api/client-error", {
    headers: { "Content-Type": "application/json", Origin: new URL(member.url()).origin },
    data: { message: `${marker} for ${memberEmail}`, path: "/hours" },
  });
  expect(res.status()).toBe(204);
  await admin.goto("/admin/errors?source=client");
  const row = admin.getByTestId("error-row").filter({ hasText: marker });
  await expect(row).toBeVisible();
  await expect(row).toContainText("[email]");
  await expect(row).not.toContainText(memberEmail);

  // Delete the member's account for an emailed request: wrong email is refused
  await admin.goto(`/admin?q=${encodeURIComponent(memberEmail)}#users`);
  const item = admin.locator("#users li").filter({ hasText: memberEmail });
  await item.getByText("Delete this account and all its data").click();
  await item.getByLabel(`Type ${memberEmail} to confirm`).fill("someone.else@example.com");
  await item.getByRole("button", { name: "Delete account" }).click();
  await expect(admin.getByText("The email you typed doesn't match.")).toBeVisible();
  const again = admin.locator("#users li").filter({ hasText: memberEmail });
  await again.getByText("Delete this account and all its data").click();
  await again.getByLabel(`Type ${memberEmail} to confirm`).fill(memberEmail.toUpperCase());
  await again.getByRole("button", { name: "Delete account" }).click();
  await expect(admin.getByText("Account and all its data deleted.")).toBeVisible();
  await admin.goto(`/admin?q=${encodeURIComponent(memberEmail)}#users`);
  await expect(admin.locator("#users li").filter({ hasText: memberEmail })).toHaveCount(0);

  // Their session is gone too
  await member.goto("/dashboard");
  await expect(member).toHaveURL(/\/login/);

  // Someone else signs in on the same phone; members can't open the admin panel
  await signIn(member, "maria.demo@example.com");
  // (same phone, stale cookie from the deleted account: sign-in must still work)
  await member.waitForURL("**/dashboard");
  const adminRes = (await member.goto("/admin"))!;
  expect(adminRes.status()).toBe(404);
});
