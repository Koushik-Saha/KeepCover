import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { expectNoA11yBlockers, pdfText, signInHere, testPng, unique } from "./helpers";

/**
 * The full member journey: landing → sign up by email link → 4-step setup →
 * log hours (with a proof photo, and a second entry) → history → PDF packet.
 */
test("member: sign up → onboard → log hours → download PDF packet", async ({ page }) => {
  const email = unique("e2e.member");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // Landing → member signup
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Keep your Medicaid. Prove your 80 hours in 30 seconds a week.");
  await page.getByRole("link", { name: "I'm a member: start free" }).first().click();
  await page.waitForURL("**/login");
  await signInHere(page, email);

  // Onboarding (4 steps)
  await page.waitForURL("**/onboarding");
  await expect(page.getByText("Step 1 of 4")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByText("Please pick your state.")).toBeVisible(); // validation
  await page.selectOption("#ob-state", "TX");
  await page.fill("#ob-name", "Elena Ruiz");
  await expectNoA11yBlockers(page);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("None of these apply to me").check();
  await page.getByRole("button", { name: "Next" }).click();
  await page.fill("#ob-weekly", "20");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("No, or not every month").check();
  await page.getByRole("button", { name: "Finish" }).click();
  await page.waitForURL("**/dashboard?welcome=1");
  await expect(page.getByText("Your goal: 80 hours each month.")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "0 of 80 hours this month" })).toBeVisible();

  // Log hours with a proof photo
  await page.getByRole("link", { name: /Add hours/ }).first().click();
  await page.waitForURL("**/hours/new");
  await page.getByRole("button", { name: "4 hours" }).click();
  await page.locator("label").filter({ hasText: /^Work$/ }).click();
  await page.fill("#note", "Shift at the grocery store");
  await page.setInputFiles("#proof", { name: "paystub.png", mimeType: "image/png", buffer: testPng() });
  await expect(page.getByText("Proof ready to save")).toBeVisible();
  await page.getByRole("button", { name: "Save hours" }).click();
  await page.waitForURL("**/dashboard?saved=1");
  await expect(page.getByRole("progressbar", { name: "4 of 80 hours this month" })).toBeVisible();

  // Second entry (volunteering, typed hours with a decimal)
  await page.goto("/hours/new");
  await page.fill("#hours", "2.5");
  await page.locator("label").filter({ hasText: /^Volunteering$/ }).click();
  await page.getByRole("button", { name: "Save hours" }).click();
  await page.waitForURL("**/dashboard?saved=1");
  await expect(page.getByRole("progressbar", { name: "6.5 of 80 hours this month" })).toBeVisible();

  // Server-side rule: no more than 24 hours on one day
  await page.goto("/hours/new");
  await page.fill("#hours", "20");
  await page.locator("label").filter({ hasText: /^Work$/ }).click();
  await page.getByRole("button", { name: "Save hours" }).click();
  await expect(page.getByText("That would make more than 24 hours on one day.")).toBeVisible();

  // History shows both entries; the proof link is signed and opens
  await page.goto("/hours");
  await expect(page.getByText("6.5 of 80 hours this month")).toBeVisible();
  await expect(page.getByText("Shift at the grocery store")).toBeVisible();
  const proofHref = await page.locator('a[href^="/api/files/"]').first().getAttribute("href");
  expect(proofHref).toMatch(/\?exp=\d+&sig=/);
  expect((await page.request.get(proofHref!)).status()).toBe(200);
  expect((await page.request.get(proofHref!.split("?")[0])).status()).toBe(404); // never public

  // PDF packet: one tap from the dashboard
  await page.goto("/dashboard");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /Download proof packet/ }).first().click()]);
  expect(download.suggestedFilename()).toMatch(/^keepcover-proof-packet-\d{4}-\d{2}\.pdf$/);
  const bytes = readFileSync((await download.path())!);
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(2); // summary + attached proof photo
  const text = pdfText(bytes);
  expect(text).toContain("Elena Ruiz");
  expect(text).toContain("6.5");
  expect(text).toContain("Shift at the grocery store");

  expect(errors).toEqual([]);
});
