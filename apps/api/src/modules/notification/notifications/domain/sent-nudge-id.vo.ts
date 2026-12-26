import { EntityId } from "#api/shared/domain/model/entity-id";

// 콕과 리마인드 콕이 함께 쓴다. social의 id VO를 가져오면 타입만으로 Context가 순환해 알림이 자기 VO를 둔다
export class SentNudgeId extends EntityId<number> {
  static reconstitute(value: number): SentNudgeId {
    return new SentNudgeId(value);
  }
}
