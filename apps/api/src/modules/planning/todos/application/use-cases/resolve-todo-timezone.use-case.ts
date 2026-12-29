import type { UserTimezoneReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  parseDeviceReportedTimezone,
  resolveWallClockTimezone,
} from "#api/shared/domain/time/timezone-name";

interface TodoTimezoneResolverDependencies {
  readonly ownerTimezone: Pick<UserTimezoneReaderPort, "findStoredTimezone">;
}

/**
 * 할 일 쓰기가 벽시계를 해석할 시간대를 정한다. 요청 → 저장값 → 기본값 순서이고 규칙은 여기 하나다.
 * 앱은 늘 헤더를 보내므로 DB를 읽는 일은 헤더가 없거나 잘못됐거나 UTC(기기 시간대를 못 읽은 출시 앱)인 요청뿐이다.
 */
export class ResolveTodoTimezoneUseCase {
  readonly #dependencies: TodoTimezoneResolverDependencies;

  constructor(dependencies: TodoTimezoneResolverDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(userId: string, requested: string | undefined): Promise<string> {
    const timezone = parseDeviceReportedTimezone(requested);
    if (timezone != null) {
      return timezone;
    }
    return resolveWallClockTimezone(
      await this.#dependencies.ownerTimezone.findStoredTimezone(UserId.reconstitute(userId)),
    );
  }
}
