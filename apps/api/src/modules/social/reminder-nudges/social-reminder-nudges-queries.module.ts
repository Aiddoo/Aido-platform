import { Module } from "@nestjs/common";

import { ReminderNudgeAvailabilityReaderPort } from "./application/ports/reminder-nudge-availability.reader.port.js";
import { DrizzleReminderNudgeAvailabilityReader } from "./infrastructure/persistence/drizzle-reminder-nudge-availability.reader.js";

// 리마인드 콕 상태 조회만 둔다. 친구 Module이 import해도 리마인드 콕 Module(친구 Module을 import)과 순환이 없게 다른 Module을 import하지 않는다
@Module({
  providers: [
    {
      provide: ReminderNudgeAvailabilityReaderPort,
      useClass: DrizzleReminderNudgeAvailabilityReader,
    },
  ],
  exports: [ReminderNudgeAvailabilityReaderPort],
})
export class SocialReminderNudgesQueriesModule {}
