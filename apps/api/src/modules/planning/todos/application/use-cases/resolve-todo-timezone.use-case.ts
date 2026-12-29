import type { UserTimezoneReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  parseDeviceReportedTimezone,
  resolveWallClockTimezone,
} from "#api/shared/domain/time/timezone-name";

import type { TodoTimezoneResolverPort } from "../ports/todo-timezone-resolver.port.js";

interface TodoTimezoneResolverDependencies {
  readonly ownerTimezone: Pick<UserTimezoneReaderPort, "findStoredTimezone">;
}

// 출시 앱은 기기 시간대를 읽지 못하면 UTC를 보내므로 요청의 UTC는 무시하되 저장된 UTC는 그대로 쓴다.
export class ResolveTodoTimezoneUseCase implements TodoTimezoneResolverPort {
  readonly #dependencies: TodoTimezoneResolverDependencies;

  constructor(dependencies: TodoTimezoneResolverDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(userId: UserId, requested: string | undefined): Promise<string> {
    const timezone = parseDeviceReportedTimezone(requested);
    if (timezone != null) {
      return timezone;
    }
    const stored = await this.#dependencies.ownerTimezone.findStoredTimezone(userId);
    return resolveWallClockTimezone(stored);
  }
}
