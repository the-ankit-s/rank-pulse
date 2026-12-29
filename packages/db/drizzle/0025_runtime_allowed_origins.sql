-- Additive zero-downtime migration adding dynamic CORS & Better Auth trusted origins
-- to runtime_settings so admins can manage LAN IPs / domains live without restarting.

ALTER TABLE "runtime_settings"
  ADD COLUMN IF NOT EXISTS "allowed_origins" jsonb NOT NULL DEFAULT '[]'::jsonb;

INSERT INTO "runtime_settings" ("id", "allowed_origins")
VALUES (1, '["http://192.168.31.235:3000"]'::jsonb)
ON CONFLICT ("id") DO UPDATE
SET "allowed_origins" = CASE
  WHEN jsonb_array_length(COALESCE("runtime_settings"."allowed_origins", '[]'::jsonb)) = 0
    THEN '["http://192.168.31.235:3000"]'::jsonb
  ELSE "runtime_settings"."allowed_origins"
END;
