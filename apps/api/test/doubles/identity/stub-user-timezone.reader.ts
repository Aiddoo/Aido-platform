import type { UserTimezoneReaderPort } from "#api/modules/identity/user-preferences/identity-user-preferences.public";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export class StubUserTimezoneReader implements UserTimezoneReaderPort {
  readonly timezones: Map<string, string>;
  readCount = 0;

  constructor(timezones: Map<string, string> = new Map()) {
    this.timezones = timezones;
  }

  async findStoredTimezone(userId: UserId): Promise<string | null> {
    this.readCount += 1;
    return this.timezones.get(userId.value) ?? null;
  }
}
