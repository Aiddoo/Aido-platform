import { type KeepStateOptions } from 'react-hook-form';

// RHF 7.91 `_reset`은 keepDirtyValues만 주면 isDirty와 칸 오류를 지우고, `values`는 마운트할 때도 한 번 reset한다
/** `values`로 다시 받은 서버 값을 따르는 수정 폼. 고치던 칸·저장할 변경 표시(isDirty)·칸 오류는 남는다 */
export const SERVER_VALUES_RESET_OPTIONS = {
  keepDirtyValues: true,
  keepDirty: true,
  keepErrors: true,
} as const satisfies KeepStateOptions;
