# 인증 화면: 로그인 첫 화면과 폼

로그인 첫 화면이나 가입·로그인·비밀번호 폼을 고칠 때 읽는다. 세션과 소셜 로그인 흐름은 [인증](./auth.md)에 있다.

## 로그인 첫 화면

`app/(auth)/login.tsx`는 `LoginHero`(`components/login-hero.tsx`) 안에 소셜 버튼·글자 버튼 셋(이메일로 로그인, 회원가입, 초대 코드)·약관 한 줄을 넣는다.

- **스플래시의 실타래가 그대로 이어진다.** 지름은 `src/shared/constants/splash-yarn.json` 하나를 `app.config.ts`와 `utils/login-hero.geometry.ts`가 함께 읽고, 바탕은 둘 다 `accent-hero`다. 네이티브가 창 한가운데에 놓으므로 첫 화면도 시스템 막대까지 포함한 창 한가운데에서 시작한다. 자리는 `getLoginHeroGeometry` 한 곳이 정한다.
- 세로가 모자라면 버튼(높이 56)을 줄이지 않고 고양이를 줄이며 위로 올린다. 그래도 모자라면 화면이 스크롤된다.
- **스플래시는 첫 화면이 내린다.** 자리를 재고 그림이 모두 뜨면 `onReady`에서 내린다. 그림이 늦으면 1.5초 뒤 그대로 보이고, 화면이 뜨지 못하면 `AuthGateLayout`의 `SplashHider`가 3초 뒤 내린다. 초대·가입 링크로 다른 화면에서 시작하면 그 화면의 다음 프레임에 내린다.
- 움직임은 한 번이다. 고양이와 버튼이 나타나고 실이 풀린다. 움직임 줄이기면 다 풀린 모습으로 시작한다.
- 네이티브 스플래시는 기기의 다크 모드를 따른다. 앱에서 테마를 따로 고른 사람은 바탕의 밝기가 한 번 바뀔 수 있다(실타래의 자리는 같다).

## 폼과 단계

가입(`app/(auth)/sign-up.tsx`), 비밀번호 찾기·바꾸기는 `useStepper` 흐름이다. 단계 표와 같은 렌더러 규칙은 [hooks](./architecture/hooks.md#usestepper), 버튼 상태는 [forms](./architecture/forms.md#버튼과-제출)에 있다. 현재 비밀번호가 틀리면(`USER_0602`) `findPasswordFieldError`로 그 칸에 보인다(바꾸기는 `currentPassword` 단계로 돌아가고 탈퇴는 `password` 칸에 포커스). 가입 중복 이메일은 가입 mutation의 `onError`가 띄우는 로그인하러 가기 동작이 있는 토스트다. 재설정 코드가 마지막 제출에서 거절되면(`VERIFY_0751`·`0752`·`0754`, `findVerificationCodeFieldError`) 문구는 전역 피드백이 `errors` 카탈로그로 보이고, 폼은 `code` 칸에 오류를 두고 새 비밀번호를 지킨 채 코드 단계로 돌아가 칸을 오류 상태로 연다. 폼과 `useStepper`는 route 파일의 맨 위 화면이 갖고 단계는 같은 파일의 지역 컴포넌트다. 성공 뒤 이동(인증 화면으로, 로그인으로, 앞 화면으로)은 그 화면이 `mutateAsync` 뒤에 하고, 오류 코드별 안내에 딸린 이동(중복 이메일의 로그인하러 가기)은 기능 `onError`가 한다. 기다린 뒤 이동할 때는 그 사이 떠났는지(`navigation.isFocused()`) 먼저 본다. 비밀번호 바꾸기는 떠난 사이 바뀌었으면 폼을 비우고 첫 단계로 돌린다.
