import { VERIFICATION_CODE } from '@aido/api/vocabulary';
import { fireEvent, screen } from '@testing-library/react-native';

/** 인증 코드 칸은 글자 수를 접근성 이름에 싣는 숨은 입력 하나다. 칸이 다 차면 바로 확인한다 */
export async function typeVerificationCode(code: string) {
  await fireEvent.changeText(
    await screen.findByLabelText(`One-time passcode input, ${VERIFICATION_CODE.LENGTH} digits`),
    code,
  );
}
