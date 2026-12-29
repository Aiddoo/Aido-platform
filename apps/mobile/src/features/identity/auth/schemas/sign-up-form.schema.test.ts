import { createSignUpFormValues } from '../__tests__/auth.fixtures';
import { signUpFormSchema } from './sign-up-form.schema';

describe('signUpFormSchema', () => {
  it.each([
    ['   ', false],
    ['가', true],
    ['가'.repeat(20), true],
    ['가'.repeat(21), false],
  ])('이름 %j 검사 결과는 %s다', (name, expected) => {
    // Given
    const values = createSignUpFormValues({ name });

    // When
    const result = signUpFormSchema.safeParse(values);

    // Then
    expect(result.success).toBe(expected);
  });

  it('필수 약관에 동의하면 선택 없이도 통과하고 이메일은 서버 규칙대로 정규화한다', () => {
    // Given
    const input = createSignUpFormValues();

    // When
    const values = signUpFormSchema.parse(input);

    // Then
    expect(values).toEqual({ ...input, email: 'user@example.com' });
  });

  it.each([
    { termsAgreed: false, privacyAgreed: false },
    { termsAgreed: false, privacyAgreed: true },
    { termsAgreed: true, privacyAgreed: false },
  ])('필수 약관 동의가 %j이면 termsAgreed 오류 하나로 막는다', (agreements) => {
    // Given
    const values = createSignUpFormValues({ ...agreements, isMarketingAgreed: true });

    // When
    const result = signUpFormSchema.safeParse(values);

    // Then
    expect(result.error?.issues).toMatchObject([{ code: 'custom', path: ['termsAgreed'] }]);
  });

  it('비밀번호 확인이 다르고 필수 동의도 빠지면 두 칸의 오류를 함께 알린다', () => {
    // Given
    const values = createSignUpFormValues({ passwordConfirm: 'Password124', privacyAgreed: false });

    // When
    const result = signUpFormSchema.safeParse(values);

    // Then
    expect(result.error?.issues).toMatchObject([
      { path: ['passwordConfirm'] },
      { path: ['termsAgreed'] },
    ]);
  });

  it('서버 계약에서는 선택인 이름을 회원가입 폼에서는 필수로 요구한다', () => {
    // Given
    const values = createSignUpFormValues({ name: '' });

    // When
    const result = signUpFormSchema.safeParse(values);

    // Then
    expect(result.error?.issues).toMatchObject([{ path: ['name'] }]);
  });
});
