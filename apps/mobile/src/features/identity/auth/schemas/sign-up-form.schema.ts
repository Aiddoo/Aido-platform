import { registerSchema } from '@aido/api/contracts/auth/v1';
import { z } from 'zod';

const { email, password, passwordConfirm, name } = registerSchema.shape;

// Zod는 앞선 검사에 오류가 있으면 transform을 건너뛰므로 비밀번호 확인과 동의를 나눠 검사한다.
const requiredAgreementsSchema = z
  .object({ termsAgreed: z.boolean(), privacyAgreed: z.boolean() })
  .transform(({ termsAgreed, privacyAgreed }, context) => {
    if (!termsAgreed || !privacyAgreed) {
      context.addIssue({ code: 'custom', path: ['termsAgreed'] });
      return z.NEVER;
    }
    return { termsAgreed, privacyAgreed } as const;
  });

// 서버에서 선택인 이름을 가입 화면에서는 필수로 받는다.
export const signUpFormSchema = z
  .object({
    email,
    password,
    passwordConfirm,
    name: name.unwrap(),
    /** 혜택·소식(앱 푸시·이메일) 한 묶음. 보낼 때 마케팅·광고성 푸시 동의 둘로 나눈다 */
    isMarketingAgreed: z.boolean(),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    path: ['passwordConfirm'],
  })
  .and(requiredAgreementsSchema);

export type SignUpFormValues = z.input<typeof signUpFormSchema>;
export type SignUpFormOutput = z.output<typeof signUpFormSchema>;
