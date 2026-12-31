import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { signIn, signInHere, unique } from "./helpers";

/**
 * Navigator journey: QR/short link → new member signs up and shares →
 * appears on the navigator dashboard → navigator logs hours for them →
 * exports stats and the member list. Also checks another org can't see them.
 */
test("navigator: QR onboard → dashboard → log hours → export", async ({ browser }) => {
  const nav = await (await browser.newContext()).newPage();
  const member = await (await browser.newContext()).newPage();
  const otherOrg = await (await browser.newContext()).newPage();
  const memberEmail = unique("e2e.qr");
  const memberName = `Quinn Tester ${Date.now() % 100000}`;

  // Navigator (Riverside) opens the invite page: short link + QR + flyers
  await signIn(nav, "navigator@example.com");
  await nav.waitForURL("**/navigator");
  await nav.goto("/navigator/invite");
  const link = (await nav.getByTestId("join-link").textContent())!.trim();
  expect(link).toMatch(/\/j\/[A-Z2-9]{6}$/);
  await expect(nav.locator("svg").first()).toBeVisible(); // QR code
  const flyer = await nav.request.get("/api/org/flyer?lang=es");
  expect(flyer.headers()["content-type"]).toBe("application/pdf");

  // New member scans the QR (opens the short link), signs up, shares
  await member.goto(new URL(link).pathname);
  await expect(member.getByRole("heading", { name: /Join .* on KeepCover/ })).toBeVisible();
  await member.getByRole("link", { name: "Get started" }).click();
  await member.waitForURL("**/login?next=*");
  await signInHere(member, memberEmail);
  await member.waitForURL("**/join/*");
  await member.getByRole("button", { name: "Yes, join and share my hours" }).click();
  await member.waitForURL("**/onboarding");
  await member.selectOption("#ob-state", "GA");
  await member.fill("#ob-name", memberName);
  await member.getByRole("button", { name: "Next" }).click();
  await member.getByLabel("None of these apply to me").check();
  await member.getByRole("button", { name: "Next" }).click();
  await member.fill("#ob-weekly", "10");
  await member.getByRole("button", { name: "Finish" }).click();
  await member.waitForURL("**/dashboard?welcome=1");
  await expect(member.getByText(/You joined .* and are sharing your hours\./)).toBeVisible();

  // They appear on the navigator dashboard
  await nav.goto(`/navigator?q=${encodeURIComponent(memberName.split(" ")[0])}`);
  const row = nav.getByRole("link", { name: `View ${memberName}` });
  await expect(row).toBeVisible();
  const detailPath = (await row.getAttribute("href"))!;
  await row.click();
  await nav.waitForURL(`**${detailPath}`);
  await expect(nav.getByText("Has not logged hours yet")).toBeVisible();

  // Navigator logs hours on their behalf
  await nav.fill("#nav-hours", "3");
  await nav.locator("label").filter({ hasText: /^Work$/ }).click();
  await nav.fill("#nav-note", "Phoned in hours");
  await nav.getByRole("button", { name: "Save hours for member" }).click();
  await nav.waitForURL("**logged=1*");
  await expect(nav.getByText("Hours saved for the member.")).toBeVisible();
  await expect(nav.getByText("3 of 80 hours").first()).toBeVisible();
  await member.goto("/hours");
  await expect(member.getByText("Added by a navigator")).toBeVisible();

  // Export stats + member list
  await nav.goto("/navigator/stats");
  const [sumDl] = await Promise.all([nav.waitForEvent("download"), nav.getByRole("link", { name: "Download summary (CSV)" }).click()]);
  const summary = readFileSync((await sumDl.path())!, "utf8");
  expect(summary).toMatch(/members_enrolled,\d+/);
  expect(summary).toMatch(/pct_on_track,\d+/);
  const [memDl] = await Promise.all([nav.waitForEvent("download"), nav.getByRole("link", { name: "Download member list (CSV)" }).click()]);
  const list = readFileSync((await memDl.path())!, "utf8");
  expect(list).toContain(memberName);

  // Org isolation: the Eastside navigator can't see this Riverside member
  await signIn(otherOrg, "navigator.eastside@example.com");
  await otherOrg.waitForURL("**/navigator");
  await expect(otherOrg.getByText(memberName)).toHaveCount(0);
  expect((await otherOrg.goto(detailPath))!.status()).toBe(404);
  const memberId = detailPath.split("/").pop();
  expect((await otherOrg.request.get(`/api/packet?member=${memberId}`)).status()).toBe(404);
  const otherCsv = await (await otherOrg.request.get("/api/org/export?type=members")).text();
  expect(otherCsv).not.toContain(memberName);

  // Member stops sharing → navigator loses access at once
  await member.goto("/settings");
  await member.getByRole("button", { name: "Stop sharing" }).click();
  await member.waitForURL("**/settings?saved=1*");
  expect((await nav.goto(detailPath))!.status()).toBe(404);
});
