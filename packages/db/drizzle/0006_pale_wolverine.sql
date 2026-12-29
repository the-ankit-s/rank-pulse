ALTER TYPE "public"."quarantine_status" ADD VALUE 'ESCALATED' BEFORE 'APPROVED';--> statement-breakpoint
ALTER TYPE "public"."quarantine_status" ADD VALUE 'DISMISSED';