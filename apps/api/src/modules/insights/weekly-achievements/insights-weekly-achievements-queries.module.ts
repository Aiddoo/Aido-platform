import { Module } from "@nestjs/common";

import { provideUseCase } from "#api/platform/di/provide-use-case";

import { WeeklyAchievementWriterPort } from "./application/ports/weekly-achievement-writer.port.js";
import { WeeklyAchievementRepositoryPort } from "./application/ports/weekly-achievement.repository.port.js";
import { RecordWeeklyAchievementsUseCase } from "./application/use-cases/record-weekly-achievements.use-case.js";
import { WeeklyAchievementWriterAdapter } from "./infrastructure/adapters/weekly-achievement-writer.adapter.js";
import { DrizzleWeeklyAchievementRepository } from "./infrastructure/persistence/drizzle-weekly-achievement.repository.js";

// 아래층인 notification이 주간 기록을 쓰는 포트만 둔다. 기능 Module은 identity 설정 Module을 import하므로
// 이 Module은 다른 Module을 import하지 않아 순환하지 않는다
@Module({
  providers: [
    { provide: WeeklyAchievementRepositoryPort, useClass: DrizzleWeeklyAchievementRepository },
    provideUseCase(RecordWeeklyAchievementsUseCase, {
      weeklyAchievementRepository: WeeklyAchievementRepositoryPort,
    }),
    { provide: WeeklyAchievementWriterPort, useClass: WeeklyAchievementWriterAdapter },
  ],
  exports: [WeeklyAchievementWriterPort],
})
export class InsightsWeeklyAchievementsQueriesModule {}
