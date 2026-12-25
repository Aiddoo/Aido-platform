import { ErrorCode } from "@aido/api/errors";

import { InMemoryUserRepository } from "#test/doubles/identity/in-memory-user.repository";
import { StubUserTagGenerator } from "#test/doubles/identity/stub-user-tag-generator";
import { SilentLogger } from "#test/doubles/platform/silent-logger";
import { createUserFixture } from "#test/fixtures/identity/session.fixture";

import { UserLogEvent } from "../users.log-events.js";
import { IssueUserTagUseCase } from "./issue-user-tag.use-case.js";

const TAKEN_TAG = "TAKEN234";
const MAX_ATTEMPTS = 5;

function createUseCase(...userTags: string[]) {
  const logger = new SilentLogger();
  const useCase = new IssueUserTagUseCase({
    userRepository: new InMemoryUserRepository([createUserFixture({ userTag: TAKEN_TAG })]),
    userTagGenerator: new StubUserTagGenerator(...userTags),
    logger,
  });
  return { useCase, logger };
}

describe("IssueUserTagUseCase — 겹치지 않는 사용자 태그", () => {
  it("다른 사용자가 쓰는 태그가 나오면 기록하고 다음 태그를 준다", async () => {
    // Given
    const { useCase, logger } = createUseCase(TAKEN_TAG, "FREE2345");

    // When
    const userTag = await useCase.execute();

    // Then
    expect(userTag).toBe("FREE2345");
    expect(logger.messages).toEqual([{ event: UserLogEvent.USER_TAG_COLLIDED, attempt: 1 }]);
  });

  it("다섯 번 모두 겹치면 USER_0611로 거부한다", async () => {
    // Given
    const { useCase } = createUseCase(...Array.from({ length: MAX_ATTEMPTS }, () => TAKEN_TAG));

    // When
    const result = useCase.execute();

    // Then
    await expect(result).rejects.toMatchObject({
      errorCode: ErrorCode.USER_0611,
      details: { attempts: MAX_ATTEMPTS },
    });
  });
});
