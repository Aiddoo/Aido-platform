export interface LoginEmailHandoffStore {
  getSnapshot(): string | null;
  carry(email: string): void;
  clear(): void;
}

/** 가입하려던 이메일을 로그인 화면에 한 번 넘긴다. 주소는 개인정보라 URL·화면 기록·저장소에 남기지 않고 메모리에만 둔다 */
export function createLoginEmailHandoffStore(): LoginEmailHandoffStore {
  let carriedEmail: string | null = null;

  return {
    getSnapshot: () => carriedEmail,
    carry: (email) => {
      carriedEmail = email;
    },
    clear: () => {
      carriedEmail = null;
    },
  };
}
