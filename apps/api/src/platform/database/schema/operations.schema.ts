import {
  ADMIN_NOTIFICATION_LIMITS,
  type BroadcastCampaignStatus,
  type BroadcastDeliveryMode,
  type BroadcastTargetFilter,
  type NotificationPurpose,
  type SupportedLocale,
} from "@aido/api/vocabulary";
import { sql } from "drizzle-orm";
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { createEntityId } from "../../../shared/domain/model/entity-id.js";
import { instant } from "../columns/temporal-columns.js";
import { notificationActionType } from "./enums.schema.js";

/** 언어별 문구. 수신자 언어에 항목이 없으면 title·body를 쓴다 */
export type BroadcastLocalizedContentColumn = Partial<
  Record<SupportedLocale, { title: string; body: string }>
>;

/** 기존 캠페인은 발송 목적을 저장하지 않았다. */
export type BroadcastDeliveryColumn = { purpose?: NotificationPurpose } & (
  | { mode: Extract<BroadcastDeliveryMode, "NOW"> }
  | {
      mode: Extract<BroadcastDeliveryMode, "RECIPIENT_LOCAL_TIME">;
      localTime: string;
      date: string;
    }
);

export const broadcastCampaign = pgTable(
  "BroadcastCampaign",
  {
    actionType: notificationActionType(),
    actionUrl: text(),
    body: varchar({ length: ADMIN_NOTIFICATION_LIMITS.BODY_MAX_LENGTH }).notNull(),
    completedAt: instant(),
    createdAt: instant()
      .default(sql`now()`)
      .notNull(),
    cursorUserId: text(),
    delivery: jsonb().$type<BroadcastDeliveryColumn>(),
    failureReason: varchar({ length: 500 }),
    force: boolean().default(false).notNull(),
    id: text().primaryKey().$defaultFn(createEntityId),
    localizedContent: jsonb().$type<BroadcastLocalizedContentColumn>(),
    processedCount: integer().default(0).notNull(),
    queuedCount: integer().default(0).notNull(),
    requestId: uuid().notNull(),
    startedAt: instant(),
    status: varchar({ length: 20 }).$type<BroadcastCampaignStatus>().default("QUEUED").notNull(),
    targetFilter: varchar({ length: 40 }).$type<BroadcastTargetFilter>().notNull(),
    title: varchar({ length: ADMIN_NOTIFICATION_LIMITS.TITLE_MAX_LENGTH }).notNull(),
    // 도메인이 ClockPort 값으로 채운다
    updatedAt: instant().notNull(),
  },
  (table) => [
    unique("BroadcastCampaign_requestId_key").on(table.requestId),
    index("BroadcastCampaign_status_createdAt_idx").on(table.status, table.createdAt),
  ],
);

/** 수신자 현지 시각 묶음마다 한 번만 남는 발송 원장. 알림과 같은 트랜잭션에 써서 작업 재시도가 다시 보내지 않는다 */
export const broadcastDeliveryReceipt = pgTable(
  "BroadcastDeliveryReceipt",
  {
    campaignId: text().notNull(),
    deliveredAt: instant().notNull(),
    // 묶음의 첫 사용자 ID. 분배는 사용자를 캠페인마다 한 번만 지나가 묶음끼리 겹치지 않는다
    groupKey: text().notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.campaignId, table.groupKey],
      name: "BroadcastDeliveryReceipt_pkey",
    }),
    foreignKey({
      columns: [table.campaignId],
      foreignColumns: [broadcastCampaign.id],
      name: "BroadcastDeliveryReceipt_campaignId_fkey",
    })
      .onUpdate("cascade")
      .onDelete("cascade"),
  ],
);
