-- AlterTable
ALTER TABLE "Exemption" ADD COLUMN     "sentToStateAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "HourEntry" ADD COLUMN     "clientId" VARCHAR(64);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "monthlyTarget" INTEGER NOT NULL DEFAULT 80,
ADD COLUMN     "name" VARCHAR(100),
ADD COLUMN     "onboardedAt" TIMESTAMP(3),
ADD COLUMN     "state" CHAR(2),
ADD COLUMN     "usualWeeklyHours" DOUBLE PRECISION;

-- CreateIndex
CREATE UNIQUE INDEX "HourEntry_userId_clientId_key" ON "HourEntry"("userId", "clientId");


-- Accounts that existed before onboarding was added skip it.
UPDATE "User" SET "onboardedAt" = "createdAt" WHERE "onboardedAt" IS NULL;

-- Exemption status now follows whether a document is uploaded.
UPDATE "Exemption" SET "status" = 'documented' WHERE "documentUrl" IS NOT NULL;
UPDATE "Exemption" SET "status" = 'claimed' WHERE "documentUrl" IS NULL;
