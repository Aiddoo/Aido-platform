import { createEntityId, EntityId } from "#api/shared/domain/model/entity-id";

export class UserId extends EntityId<string> {
  static generate(): UserId {
    return new UserId(createEntityId());
  }

  static reconstitute(raw: string): UserId {
    return new UserId(raw);
  }
}
