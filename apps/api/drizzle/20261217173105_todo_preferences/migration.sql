CREATE TYPE "TodoPriority" AS ENUM('NONE', 'HIGH', 'MEDIUM', 'LOW');--> statement-breakpoint
ALTER TABLE "Todo" ADD COLUMN "priority" "TodoPriority" DEFAULT 'NONE'::"TodoPriority" NOT NULL;--> statement-breakpoint
ALTER TABLE "Todo" ADD COLUMN "reminderMinutes" smallint[];--> statement-breakpoint
ALTER TABLE "TodoSeries" ADD COLUMN "priority" "TodoPriority" DEFAULT 'NONE'::"TodoPriority" NOT NULL;--> statement-breakpoint
ALTER TABLE "TodoSeries" ADD COLUMN "reminderMinutes" smallint[];