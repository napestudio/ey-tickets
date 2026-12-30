-- Google sign-in and the NextAuth Prisma adapter were removed (credentials +
-- JWT sessions only), so these adapter tables are no longer read or written.
-- Any rows left are unusable (OAuth links / DB sessions of a removed flow).

-- DropForeignKey
ALTER TABLE "Account" DROP CONSTRAINT "Account_userId_fkey";

-- DropForeignKey
ALTER TABLE "Session" DROP CONSTRAINT "Session_userId_fkey";

-- DropTable
DROP TABLE "Account";

-- DropTable
DROP TABLE "Session";

