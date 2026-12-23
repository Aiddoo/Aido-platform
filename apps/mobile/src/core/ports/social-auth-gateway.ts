/** 어댑터 교체와 외부 재사용을 위해 열어 둔 포트 타입 @public */
export interface OAuthSessionRequest {
  startPath: string;
  callbackPath: string;
  /** `redirect_uri` 뒤에 붙일 시작 쿼리 */
  params: Record<string, string>;
}

/** 어댑터 교체와 외부 재사용을 위해 열어 둔 포트 타입 @public */
export type OAuthSessionResult =
  | {
      type: 'success';
      url: string;
      queryParams: Record<string, string>;
      /** 이 세션을 시작한 앱만 아는 값. 받은 코드를 바꿀 때 함께 보내야 서버가 받는다(PKCE) */
      codeVerifier: string;
    }
  | { type: 'cancelled' }
  | { type: 'failed' };

export type AppleSignInResult =
  | { type: 'success'; identityToken: string; nonce: string; givenName: string | null }
  | { type: 'cancelled' }
  | { type: 'no-token' }
  | { type: 'invalid-response' }
  | { type: 'unavailable' }
  | { type: 'failed' };

export interface SocialAuthGateway {
  openOAuthSession(request: OAuthSessionRequest): Promise<OAuthSessionResult>;
  signInWithApple(): Promise<AppleSignInResult>;
  /** 브라우저 세션이 딥링크로 돌아왔을 때 세션을 끝낸다. 해당 세션이 없으면 아무것도 하지 않는다 */
  completeOAuthSession(): void;
}
