import { compact } from "es-toolkit";
import { z } from "zod";

/** 스토어 심사용 계정 id(쉼표로 구분). 심사 크롤러가 비밀번호 변경·탈퇴를 눌러도 심사 로그인이 깨지지 않게 막는다 */
export const storeReviewSchema = z.object({
  STORE_REVIEW_ACCOUNT_IDS: z
    .string()
    .default("")
    .transform((value) => compact(value.split(",").map((userId) => userId.trim()))),
});

export type StoreReviewConfig = z.infer<typeof storeReviewSchema>;
