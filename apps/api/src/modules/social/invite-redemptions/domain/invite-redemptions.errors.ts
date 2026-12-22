import { ErrorCode } from "@aido/api/errors";

import { DomainException } from "#api/shared/domain/exceptions/domain.exception";

export function invalidRedemptionTransition(from: string, to: string): DomainException {
  return new DomainException(ErrorCode.SYS_0001, {
    detail: "Invalid invite redemption transition",
    from,
    to,
  });
}
