import { Module } from "@nestjs/common";

import { IdentityUserPreferencesModule } from "#api/modules/identity/user-preferences/identity-user-preferences.public";

import { INSIGHTS_WEEKLY_ACHIEVEMENTS_PROVIDERS } from "./insights-weekly-achievements.providers.js";
import { WeeklyAchievementController } from "./presentation/http/v1/weekly-achievement.controller.js";

@Module({
  imports: [IdentityUserPreferencesModule],
  controllers: [WeeklyAchievementController],
  providers: [...INSIGHTS_WEEKLY_ACHIEVEMENTS_PROVIDERS],
})
export class InsightsWeeklyAchievementsModule {}
