ALTER TABLE "user_otps" ADD COLUMN "issued_at" timestamp with time zone;--> statement-breakpoint
-- Previous versions preserved updated_at on failed attempts, so it records the last issuance.
UPDATE "user_otps" SET "issued_at" = "updated_at";--> statement-breakpoint
ALTER TABLE "user_otps" ALTER COLUMN "issued_at" SET NOT NULL;
