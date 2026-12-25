import { useLoginEmailHandoffStore } from '@src/bootstrap/providers/di-context';
import { useEffect, useState } from 'react';

/** 가입 화면에서 넘어온 이메일. 한 번 읽으면 지워 다음에 여는 로그인 화면은 빈 칸으로 시작한다 */
export function useCarriedLoginEmail(): string {
  const store = useLoginEmailHandoffStore();
  const [email] = useState(() => store.getSnapshot() ?? '');

  useEffect(() => store.clear(), [store]);

  return email;
}
