-- CreateEnum
CREATE TYPE "ReminderRecipient" AS ENUM ('member', 'helper');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('sent', 'logged', 'failed');

-- CreateEnum
CREATE TYPE "InboundOutcome" AS ENUM ('entries_created', 'command', 'unreadable', 'rejected', 'duplicate');

-- AlterEnum
ALTER TYPE "ReminderChannel" ADD VALUE 'whatsapp';

-- AlterEnum: rename the old values in place so existing rows keep working.
ALTER TYPE "ReminderType" RENAME VALUE 'at_risk' TO 'nudge';
ALTER TYPE "ReminderType" RENAME VALUE 'deadline_soon' TO 'deadline_7';
ALTER TYPE "ReminderType" ADD VALUE IF NOT EXISTS 'deadline_2';
ALTER TYPE "ReminderType" ADD VALUE IF NOT EXISTS 'goal_met';
ALTER TYPE "ReminderType" ADD VALUE IF NOT EXISTS 'reply_confirmation';
ALTER TYPE "ReminderType" ADD VALUE IF NOT EXISTS 'helper_intro';

-- DropIndex
DROP INDEX "ReminderLog_userId_type_sentAt_idx";

-- AlterTable
ALTER TABLE "ReminderLog" ADD COLUMN     "body" TEXT,
ADD COLUMN     "error" VARCHAR(300),
ADD COLUMN     "eventKey" VARCHAR(40),
ADD COLUMN     "helperId" TEXT,
ADD COLUMN     "provider" VARCHAR(32),
ADD COLUMN     "recipient" "ReminderRecipient" NOT NULL DEFAULT 'member',
ADD COLUMN     "status" "ReminderStatus" NOT NULL DEFAULT 'sent',
ADD COLUMN     "subject" VARCHAR(200),
ADD COLUMN     "toMasked" VARCHAR(80);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "replyToken" TEXT,
ADD COLUMN     "smsRemindersEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TrustedHelper" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "language" "Language" NOT NULL DEFAULT 'en',
    "memberLabel" VARCHAR(60) NOT NULL,
    "consentGivenAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "helperOptedOutAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrustedHelper_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboundMessage" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "channel" "ReminderChannel" NOT NULL,
    "externalId" VARCHAR(200) NOT NULL,
    "fromMasked" VARCHAR(80),
    "outcome" "InboundOutcome" NOT NULL,
    "entriesCreated" INTEGER NOT NULL DEFAULT 0,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrustedHelper_userId_revokedAt_idx" ON "TrustedHelper"("userId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "InboundMessage_externalId_key" ON "InboundMessage"("externalId");

-- CreateIndex
CREATE INDEX "InboundMessage_userId_receivedAt_idx" ON "InboundMessage"("userId", "receivedAt");

-- CreateIndex
CREATE INDEX "ReminderLog_userId_recipient_sentAt_idx" ON "ReminderLog"("userId", "recipient", "sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_replyToken_key" ON "User"("replyToken");

-- AddForeignKey
ALTER TABLE "ReminderLog" ADD CONSTRAINT "ReminderLog_helperId_fkey" FOREIGN KEY ("helperId") REFERENCES "TrustedHelper"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrustedHelper" ADD CONSTRAINT "TrustedHelper_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboundMessage" ADD CONSTRAINT "InboundMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

