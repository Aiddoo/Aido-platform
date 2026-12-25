import { EntityId } from "#api/shared/domain/model/entity-id";

// social의 id VO를 가져오면 타입만으로 Context가 순환해 알림이 자기 VO를 둔다
export class SentCheerId extends EntityId<number> {
  static reconstitute(value: number): SentCheerId {
    return new SentCheerId(value);
  }
}
