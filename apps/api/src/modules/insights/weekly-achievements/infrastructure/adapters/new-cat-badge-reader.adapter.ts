import { Injectable } from "@nestjs/common";

import {
  type NewCatBadgeCriteria,
  NewCatBadgeReaderPort,
} from "../../application/ports/new-cat-badge.reader.port.js";
import { ListNewCatBadgeUserIdsUseCase } from "../../application/use-cases/list-new-cat-badge-user-ids.use-case.js";

// 다른 Context에 여는 문. 입력은 UseCase 조회와 같아 그대로 넘긴다
@Injectable()
export class NewCatBadgeReaderAdapter extends NewCatBadgeReaderPort {
  readonly #listNewCatBadgeUserIds: Pick<ListNewCatBadgeUserIdsUseCase, "execute">;

  constructor(listNewCatBadgeUserIds: ListNewCatBadgeUserIdsUseCase) {
    super();
    this.#listNewCatBadgeUserIds = listNewCatBadgeUserIds;
  }

  listUserIdsWithNewCatBadge(criteria: NewCatBadgeCriteria): Promise<ReadonlySet<string>> {
    return this.#listNewCatBadgeUserIds.execute(criteria);
  }
}
