import type { ApplicationLoggerPort } from "#api/shared/application/ports/application-logger.port";

import type { UserTagGeneratorPort } from "../ports/user-tag-generator.port.js";
import type { UserRepositoryPort } from "../ports/user.repository.port.js";
import { userTagGenerationFailed } from "../users.errors.js";
import { UserLogEvent } from "../users.log-events.js";

const MAX_USER_TAG_ATTEMPTS = 5;

interface IssueUserTagDependencies {
  readonly userRepository: Pick<UserRepositoryPort, "existsByUserTag">;
  readonly userTagGenerator: UserTagGeneratorPort;
  readonly logger: Pick<ApplicationLoggerPort, "warn">;
}

/** 아직 아무도 쓰지 않은 사용자 태그를 만든다. 확인한 뒤 다른 가입이 먼저 넣은 태그는 저장할 때 유일 제약이 막는다 */
export class IssueUserTagUseCase {
  readonly #dependencies: IssueUserTagDependencies;

  constructor(dependencies: IssueUserTagDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(): Promise<string> {
    const { userRepository, userTagGenerator, logger } = this.#dependencies;
    for (let attempt = 1; attempt <= MAX_USER_TAG_ATTEMPTS; attempt += 1) {
      const userTag = userTagGenerator.generate();
      if (!(await userRepository.existsByUserTag(userTag))) {
        return userTag;
      }
      logger.warn({ event: UserLogEvent.USER_TAG_COLLIDED, attempt });
    }
    throw userTagGenerationFailed(MAX_USER_TAG_ATTEMPTS);
  }
}
