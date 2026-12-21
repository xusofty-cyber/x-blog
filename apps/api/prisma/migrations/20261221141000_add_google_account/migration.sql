-- CreateTable: Google 管理（纯加法迁移，不影响现有博客、邮箱与 MUSE/GitHub 表）
CREATE TABLE "GoogleAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL,
    "encryptedTotpSecret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GoogleAccount_email_key" ON "GoogleAccount"("email");
