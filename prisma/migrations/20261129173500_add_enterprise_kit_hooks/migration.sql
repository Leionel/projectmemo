-- Huawei Account Kit 主体预留：可空 UnionID，不影响现有账号登录。
ALTER TABLE "User" ADD COLUMN "huaweiUnionId" TEXT;

-- CreateTable
CREATE TABLE "DevicePushToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'HARMONY',
    "pushToken" TEXT NOT NULL,
    "deviceKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DevicePushToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_huaweiUnionId_key" ON "User"("huaweiUnionId");

-- CreateIndex
CREATE UNIQUE INDEX "DevicePushToken_pushToken_key" ON "DevicePushToken"("pushToken");

-- CreateIndex
CREATE INDEX "DevicePushToken_userId_platform_idx" ON "DevicePushToken"("userId", "platform");
