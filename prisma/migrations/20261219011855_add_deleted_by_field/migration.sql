-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "deletedBy" INTEGER;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deletedBy" INTEGER;
