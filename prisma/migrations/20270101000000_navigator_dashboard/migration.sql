-- CreateEnum
CREATE TYPE "JoinSource" AS ENUM ('settings', 'link', 'admin');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('view_member_list', 'view_member', 'view_proof_file', 'download_packet', 'log_hours', 'send_reminder', 'export_csv', 'view_stats', 'download_flyer', 'rotate_join_link', 'invite_navigator', 'remove_navigator', 'member_joined');

-- AlterTable
ALTER TABLE "HourEntry" ADD COLUMN     "enteredById" TEXT;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "joinedVia" "JoinSource" NOT NULL DEFAULT 'settings';

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "joinCode" VARCHAR(12);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "organizationId" TEXT,
    "memberId" TEXT,
    "action" "AuditAction" NOT NULL,
    "detail" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_organizationId_action_createdAt_idx" ON "AuditLog"("organizationId", "action", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_memberId_createdAt_idx" ON "AuditLog"("memberId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_joinCode_key" ON "Organization"("joinCode");

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HourEntry" ADD CONSTRAINT "HourEntry_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

