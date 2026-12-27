# OfflineBanner

기기가 오프라인일 때 화면 위에 겹쳐 알리는 작은 알약입니다. 화면을 밀지 않습니다. 앱 루트(`AppProviders`)에 한 번만 둡니다.

## 사용법

```tsx
import { OfflineBanner } from '@src/shared/ui';

{
  children;
}
<OfflineBanner />;
```

- 연결 상태는 `useIsOnline()`(React Query `onlineManager`)에서 읽습니다. 연결 감지는 `OnlineManagerProvider`가
  `NetworkStatusGateway`(expo-network)를 `onlineManager`에 연결해 한 곳에서 합니다. 화면마다 상태를 두지 않습니다.
- 자리는 토스트와 같은 `useToastPlacement`가 정해 헤더의 뒤로 가기·오른쪽 버튼과 Duo 레일을 비웁니다. 누름을 받지 않아
  아래 화면은 그대로 눌립니다.
- 앱이 앞에 있는 동안 2초 넘게 끊겨 있어야 나타납니다. Android는 뒤에 있던 앱으로 돌아온 직후 잠깐 오프라인으로
  보입니다. 한 번 나타나면 앱을 나갔다 와도 다시 연결될 때까지 그대로 있습니다.
- 나타날 때 스크린 리더에 문구를 알리고 `offline_banner_shown`을 한 번 보냅니다. 들어오고 나가는 페이드는 동작 줄이기 설정을 따릅니다.
- 오프라인 동안 쿼리는 멈춰 로딩·캐시를 보이고, 다시 연결되면 React Query가 이어서 불러옵니다.

## Props

없음.
