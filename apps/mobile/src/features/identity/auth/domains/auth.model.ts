import { VERIFICATION_CODE } from '@aido/api/vocabulary';
import { z } from 'zod';

const VERIFICATION_CODE_PATTERN = new RegExp(`^\\d{${VERIFICATION_CODE.LENGTH}}$`, 'u');

/** 서버 계약과 같이 숫자만 정해진 자리 수다. 아니면 보내지 않고 칸을 오류로 보인다 */
export function isVerificationCode(code: string): boolean {
  return VERIFICATION_CODE_PATTERN.test(code);
}

const registerResultSchema = z.object({
  /** 인증 메일을 발송 큐에 담았는지. false면 가입은 됐고 재발송으로 다시 받는다 */
  isEmailSent: z.boolean(),
});
export type RegisterResult = z.infer<typeof registerResultSchema>;
