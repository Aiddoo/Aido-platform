import { UserStreakAccessPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import { StreakAdapter } from "./streak.adapter.js";

class UserStreakAccessWithoutPreference extends UserStreakAccessPort {
  async recordTodoToggle(): Promise<void> {}

  async findPreferenceReadModel(): Promise<null> {
    return null;
  }
}

describe("StreakAdapter", () => {
  it("설정 행이 없는 사용자는 스트릭 0과 완료일 없음으로 읽는다", async () => {
    // Given
    const adapter = new StreakAdapter(new UserStreakAccessWithoutPreference());

    // When
    const context = await adapter.getStreakContext(UserId.reconstitute("user-1"));

    // Then
    expect(context).toEqual({ currentStreak: 0, lastCompletedDate: null });
  });
});
