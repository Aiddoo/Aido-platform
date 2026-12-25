import { Module } from "@nestjs/common";

import { NudgeAvailabilityReaderPort } from "./application/ports/nudge-availability.reader.port.js";
import { DrizzleNudgeAvailabilityReader } from "./infrastructure/persistence/drizzle-nudge-availability.reader.js";

// 콕 상태 조회만 둔다. 친구의 할 일 목록이 import해도 콕 Module(친구 Module을 import)을 거치지 않게 다른 Module을 import하지 않는다
@Module({
  providers: [{ provide: NudgeAvailabilityReaderPort, useClass: DrizzleNudgeAvailabilityReader }],
  exports: [NudgeAvailabilityReaderPort],
})
export class SocialNudgesQueriesModule {}
