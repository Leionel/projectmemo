-- CreateTable
CREATE TABLE "ProjectShareSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "snapshotJson" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectShareSnapshot_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectShareSnapshot_token_key" ON "ProjectShareSnapshot"("token");

-- CreateIndex
CREATE INDEX "ProjectShareSnapshot_projectId_createdAt_idx" ON "ProjectShareSnapshot"("projectId", "createdAt");
