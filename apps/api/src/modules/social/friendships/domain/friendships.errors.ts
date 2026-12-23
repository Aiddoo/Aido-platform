import { ErrorCode } from "@aido/api/errors";

import { DomainException } from "#api/shared/domain/exceptions/domain.exception";

export function invalidUserSearchTerm(query: string): DomainException {
  return new DomainException(ErrorCode.FOLLOW_0911, { query });
}

export function invalidUserSearchCursor(cursor: string): DomainException {
  return new DomainException(ErrorCode.FOLLOW_0912, { cursor });
}

export function invalidUserTag(userTag: string): DomainException {
  return new DomainException(ErrorCode.SYS_0002, { userTag });
}
