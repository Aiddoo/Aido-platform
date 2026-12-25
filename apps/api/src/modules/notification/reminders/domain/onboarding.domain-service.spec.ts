import {
  decideOnboardingGuide,
  type OnboardingDay,
  type OnboardingGuide,
  type OnboardingProgress,
  resolveOnboardingDeepLinkPath,
} from "./onboarding.domain-service.js";

const NOTHING_DONE: OnboardingProgress = { todoCount: 0, completedCount: 0, hasFriend: false };

describe("decideOnboardingGuide — 이미 한 일은 권하지 않는다", () => {
  it.each<[OnboardingDay, Partial<OnboardingProgress>, OnboardingGuide | null]>([
    [0, {}, { day: 0 }],
    [0, { todoCount: 1 }, null],
    [1, {}, { day: 1, hasTodo: false }],
    [1, { todoCount: 1 }, { day: 1, hasTodo: true }],
    [1, { todoCount: 1, completedCount: 1 }, null],
    [2, {}, { day: 2 }],
    [2, { hasFriend: true }, null],
    [3, { todoCount: 1, completedCount: 1, hasFriend: true }, { day: 3 }],
    [5, { todoCount: 4, completedCount: 3 }, { day: 5, completedCount: 3 }],
    [7, {}, { day: 7, completedCount: 0 }],
  ])("Day %i에 %o이면 %o다", (day, progress, expected) => {
    // When
    const guide = decideOnboardingGuide(day, { ...NOTHING_DONE, ...progress });

    // Then
    expect(guide).toEqual(expected);
  });
});

describe("resolveOnboardingDeepLinkPath", () => {
  it.each<[OnboardingGuide, string]>([
    [{ day: 0 }, "/feed"],
    [{ day: 1, hasTodo: true }, "/feed"],
    [{ day: 2 }, "/friends"],
    [{ day: 3 }, "/settings/notifications"],
    [{ day: 5, completedCount: 0 }, "/feed"],
    [{ day: 5, completedCount: 1 }, "/achievements"],
    [{ day: 7, completedCount: 0 }, "/feed"],
    [{ day: 7, completedCount: 1 }, "/achievements"],
  ])("%o 안내는 %s를 연다", (guide, path) => {
    // When
    const result = resolveOnboardingDeepLinkPath(guide);

    // Then
    expect(result).toBe(path);
  });
});
