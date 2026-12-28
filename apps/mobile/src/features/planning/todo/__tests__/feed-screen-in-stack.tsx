import { TodoReminderProvider } from '@src/bootstrap/providers/todo-reminder-provider';
import { HeaderHeightContext } from 'expo-router/react-navigation';

import FeedScreen from '../../../../../app/(app)/(tabs)/(todos)/feed/index';

const HEADER_HEIGHT = 100;

/** 앱에서는 네이티브 Stack이 헤더 높이를 알려 준다. 내비게이터 없이 화면만 그리는 테스트가 그 자리를 채운다 */
export function FeedScreenInStack() {
  return (
    <HeaderHeightContext value={HEADER_HEIGHT}>
      <TodoReminderProvider>
        <FeedScreen />
      </TodoReminderProvider>
    </HeaderHeightContext>
  );
}
