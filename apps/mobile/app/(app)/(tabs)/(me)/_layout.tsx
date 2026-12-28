import { MyPageMenuPane } from '@src/bootstrap/navigation/my-page-menu-pane';
import { MyPageStack } from '@src/bootstrap/navigation/my-page-stack';
import { PaneArea } from '@src/shared/ui';

// 푸시·링크로 하위 화면을 바로 열어도 뒤로 가면 내 정보 메뉴가 나온다
export const unstable_settings = {
  anchor: 'mypage/index',
};

export default function MyPageTabLayout() {
  return (
    <PaneArea>
      <MyPageStack menu={<MyPageMenuPane />} />
    </PaneArea>
  );
}
