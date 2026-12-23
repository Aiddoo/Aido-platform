-- 새 테이블의 FK가 "BroadcastCampaign"을 잠근다. 0.5초 안에 못 잡으면 물러나 앱 요청이 밀리지 않는다.
SET LOCAL lock_timeout = '500ms';--> statement-breakpoint
CREATE TABLE "BroadcastDeliveryReceipt" (
	"campaignId" text,
	"deliveredAt" timestamp(3) NOT NULL,
	"groupKey" text,
	CONSTRAINT "BroadcastDeliveryReceipt_pkey" PRIMARY KEY("campaignId","groupKey")
);
--> statement-breakpoint
ALTER TABLE "BroadcastDeliveryReceipt" ADD CONSTRAINT "BroadcastDeliveryReceipt_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "BroadcastCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;