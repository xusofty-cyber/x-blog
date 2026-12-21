-- CreateTable: GitHub 管理（纯加法迁移，不影响现有博客、邮箱与 MUSE 表）
CREATE TABLE "GithubAccount" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "encryptedTotpSecret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GithubAccount_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GithubAccount_username_key" ON "GithubAccount"("username");
