-- Milestone 16 — RBAC + user management.
-- Adds the worker/active/last-login columns to User. The `role` column already exists
-- (default 'ADMIN' at the DB level from the init migration); new users are created via
-- Prisma/userService which always pass an explicit role, so the schema-level default
-- ('WORKER') governs application behaviour without needing a SQLite table rebuild.

ALTER TABLE "User" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN "lastLoginAt" DATETIME;
