-- CreateTable: MUSE 管理（纯加法迁移，不影响现有博客、邮箱与导航表）
CREATE TABLE "MuseAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "encryptedTotpSecret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MuseAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MuseAccount_email_key" ON "MuseAccount"("email");
