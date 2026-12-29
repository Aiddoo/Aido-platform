import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export abstract class TodoTimezoneResolverPort {
  abstract execute(userId: UserId, requested: string | undefined): Promise<string>;
}
