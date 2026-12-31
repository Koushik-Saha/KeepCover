-- CreateEnum
CREATE TYPE "PilotStatus" AS ENUM ('new', 'contacted', 'approved', 'declined');

-- CreateTable
CREATE TABLE "PilotRequest" (
    "id" TEXT NOT NULL,
    "orgName" VARCHAR(120) NOT NULL,
    "orgType" "OrgType" NOT NULL,
    "city" VARCHAR(80) NOT NULL,
    "state" CHAR(2) NOT NULL,
    "contactName" VARCHAR(100) NOT NULL,
    "contactEmail" VARCHAR(254) NOT NULL,
    "contactPhone" VARCHAR(10),
    "membersServed" VARCHAR(12) NOT NULL,
    "message" VARCHAR(1000),
    "language" "Language" NOT NULL DEFAULT 'en',
    "status" "PilotStatus" NOT NULL DEFAULT 'new',
    "organizationId" TEXT,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PilotRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PilotRequest_status_createdAt_idx" ON "PilotRequest"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "PilotRequest" ADD CONSTRAINT "PilotRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

