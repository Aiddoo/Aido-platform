-- 새 테이블의 FK가 "User"를 잠근다. 0.5초 안에 못 잡으면 물러나 앱 요청이 밀리지 않는다.
SET LOCAL lock_timeout = '500ms';--> statement-breakpoint
CREATE TABLE "TodoBatchReceipt" (
	"userId" text,
	"requestId" uuid,
	"requestHash" varchar(64) NOT NULL,
	"todoIds" integer[] NOT NULL,
	"createdAt" timestamp(3) NOT NULL,
	CONSTRAINT "TodoBatchReceipt_pkey" PRIMARY KEY("userId","requestId")
);
--> statement-breakpoint
ALTER TABLE "TodoBatchReceipt" ADD CONSTRAINT "TodoBatchReceipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;