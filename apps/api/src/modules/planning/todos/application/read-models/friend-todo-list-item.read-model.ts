import type { NudgeAvailabilityReadModel } from "#api/modules/social/nudges/social-nudges-queries.public";

import type { FriendTodoReadModel } from "./todo.read-model.js";

/** 친구의 할 일 목록 한 줄. 콕 상태는 보는 사람마다 달라 모두가 함께 쓰는 첫 페이지 캐시에는 넣지 않는다. */
export interface FriendTodoListItemReadModel extends FriendTodoReadModel {
  readonly nudgeAvailability: NudgeAvailabilityReadModel;
}
