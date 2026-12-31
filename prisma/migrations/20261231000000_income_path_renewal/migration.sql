-- Additive only: $580/month income path flag + optional renewal month (1-12).
ALTER TABLE "User" ADD COLUMN "incomePath" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "renewalMonth" INTEGER;
