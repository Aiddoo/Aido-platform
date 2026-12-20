import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

/** 스토어 심사 크롤러가 로그인하는 계정. 화면을 무작위로 눌러도 심사 로그인이 깨지지 않게 비밀번호·탈퇴를 막는다 */
export abstract class StoreReviewAccountPort {
  abstract isStoreReviewAccount(userId: UserId): boolean;
}
