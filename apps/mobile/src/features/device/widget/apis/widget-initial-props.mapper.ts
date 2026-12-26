// widgets.ios.tsx의 위젯 번들은 상대 경로 밖 import를 빈 모듈로 풀어 이 파일은 상대 경로 타입 import만 쓴다
import type { CalendarWidgetProps } from '../schemas/calendar-widget-props-payload.schema';
import type { WidgetProps } from '../schemas/widget-props-payload.schema';

/** 첫 동기화 전 로그인 안내에 쓰는 문구 */
export interface InitialWidgetCopy {
  addTodoLabel: string;
  stateTitle: string;
  stateCta: string;
}

/** 첫 동기화 전(로그아웃 안내) props. 동기화 뒤에는 앱 언어로 만든 snapshot 문구를 쓴다. */
export function toInitialWidgetProps(copy: InitialWidgetCopy): WidgetProps {
  return {
    ...copy,
    state: 'loggedOut',
    totalTodos: 0,
    completedTodos: 0,
    isComplete: false,
    topTodos: [],
    progressTitle: '',
    allDoneLabel: '',
  };
}

export function toInitialCalendarWidgetProps(copy: InitialWidgetCopy): CalendarWidgetProps {
  return {
    ...copy,
    state: 'loggedOut',
    monthLabel: '',
    longMonthLabel: '',
    weekdayLabels: [],
    weeks: [],
    summary: copy.stateCta,
  };
}

// 빌드 때 고정되는 iOS 첫 props다. 문구는 위젯 번들의 Localizable.strings 키로 넘겨 렌더러가 기기 언어로 바꾼다
export function toRegisteredWidgetProps(copy: InitialWidgetCopy): WidgetProps {
  return { ...toInitialWidgetProps(copy), localizeStateCopy: true };
}

export function toRegisteredCalendarWidgetProps(copy: InitialWidgetCopy): CalendarWidgetProps {
  return { ...toInitialCalendarWidgetProps(copy), localizeStateCopy: true };
}
