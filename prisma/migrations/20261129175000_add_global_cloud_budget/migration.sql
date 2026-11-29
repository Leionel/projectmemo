-- CreateTable
CREATE TABLE "GlobalCloudDailyUsage" (
    "day" TEXT NOT NULL PRIMARY KEY,
    "used" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" DATETIME NOT NULL
);
