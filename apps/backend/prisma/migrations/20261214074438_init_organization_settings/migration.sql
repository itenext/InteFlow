-- CreateTable
CREATE TABLE "organization_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "organization_name" TEXT NOT NULL DEFAULT 'Intenext Solutions',
    "max_active_users" INTEGER NOT NULL DEFAULT 10,
    "default_timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "organization_settings_pkey" PRIMARY KEY ("id")
);

-- Only one settings row may ever exist.
ALTER TABLE "organization_settings"
  ADD CONSTRAINT "organization_settings_single_row" CHECK ("id" = 1);

-- The 10-account limit must stay a positive number.
ALTER TABLE "organization_settings"
  ADD CONSTRAINT "organization_settings_max_active_users_positive" CHECK ("max_active_users" > 0);

-- Create the settings row with the Version 1 defaults.
INSERT INTO "organization_settings" ("id", "updated_at") VALUES (1, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
