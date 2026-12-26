import { useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useIsAnimationActive } from '@src/shared/hooks/use-is-animation-active';
import {
  type ComponentRef,
  createContext,
  type PropsWithChildren,
  type RefObject,
  use,
  useRef,
  useState,
} from 'react';
import type { View } from 'react-native';
import { match } from 'ts-pattern';

import {
  createHeartFlight,
  type HeartFlight,
  type HeartPoint,
  type HeartRect,
} from '../utils/todo-comment-heart-flight.geometry';
import { useTodoCommentReveal } from './use-todo-comment-reveal';

type ViewRef = RefObject<ComponentRef<typeof View> | null>;

/** 날고 있는 하트 하나. 새로 두 번 누르면 id가 바뀌어 처음부터 다시 그린다 */
export interface ActiveHeartFlight {
  id: number;
  flight: HeartFlight;
  onLand: () => void;
}

interface FlyHeartOptions {
  commentId: string;
  /** 두 번 누른 본문과 그 안의 자리 */
  body: ViewRef;
  tap: HeartPoint;
  /** 하트가 내려앉을 단추의 그림 */
  button: ViewRef;
  /** 하트가 내려앉은 때. 단추가 한 번 튄다 */
  onLand: () => void;
}

interface HeartFlightActions {
  /** 하트를 그릴 수 있는 면 */
  stageRef: ViewRef;
  fly: (options: FlyHeartOptions) => void;
  /** 그 댓글에서 떠난 하트만 거둔다. 댓글이 지워지거나 화면 밖으로 밀려나면 부른다 */
  cancel: (commentId: string) => void;
  land: () => void;
}

const HeartFlightActionsContext = createContext<HeartFlightActions | null>(null);
/** 하트가 뜨고 질 때 댓글 줄이 다시 그려지지 않게 값을 동작과 나눈다 */
const ActiveHeartFlightContext = createContext<ActiveHeartFlight | null>(null);

/** 댓글 화면에 날고 있는 하트는 언제나 하나다. 새로 두 번 누르면 앞 하트를 지우고 새 하트만 남는다 */
export function TodoCommentHeartFlightProvider({ children }: PropsWithChildren) {
  const { composerRef } = useTodoCommentReveal();
  const effectLevel = useEffectLevel();
  const isAnimationActive = useIsAnimationActive();
  const stageRef = useRef<ComponentRef<typeof View>>(null);
  const latestTapRef = useRef({ id: 0, commentId: '' });
  const [activeFlight, setActiveFlight] = useState<ActiveHeartFlight | null>(null);

  // 화면을 떠나거나 앱이 뒤로 가면 끝 신호를 기다리지 않고 캔버스를 내린다
  if (!isAnimationActive && activeFlight != null) {
    setActiveFlight(null);
  }

  const takeOff = async ({ commentId, body, tap, button, onLand }: FlyHeartOptions) => {
    const id = latestTapRef.current.id + 1;
    latestTapRef.current = { id, commentId };
    const [stageRect, bodyRect, buttonRect, composerRect] = await Promise.all([
      measureInWindow(stageRef),
      measureInWindow(body),
      measureInWindow(button),
      measureInWindow(composerRef),
    ]);
    // 재는 사이 또 눌렀거나 댓글이 사라졌으면 그 하트는 띄우지 않는다
    if (latestTapRef.current.id !== id) {
      return;
    }
    setActiveFlight({
      id,
      onLand,
      flight: createHeartFlight({
        stage: stageRect,
        tap: { x: bodyRect.x + tap.x, y: bodyRect.y + tap.y },
        button: buttonRect,
        composerTop: composerRect.y,
      }),
    });
  };

  const fly = (options: FlyHeartOptions) =>
    match(effectLevel)
      .with('full', () => {
        takeOff(options);
      })
      // 메모리가 적은 기기는 날리지 않고 단추만 튄다
      .with('light', () => options.onLand())
      // 동작 줄이기는 단추 색만 바뀐다
      .with('still', () => undefined)
      .exhaustive();

  const cancel = (commentId: string) => {
    if (latestTapRef.current.commentId !== commentId) {
      return;
    }
    latestTapRef.current = { id: latestTapRef.current.id + 1, commentId: '' };
    setActiveFlight(null);
  };

  const land = () => setActiveFlight(null);

  return (
    <HeartFlightActionsContext value={{ stageRef, fly, cancel, land }}>
      <ActiveHeartFlightContext value={activeFlight}>{children}</ActiveHeartFlightContext>
    </HeartFlightActionsContext>
  );
}

export function useTodoCommentHeartFlight(): HeartFlightActions {
  const actions = use(HeartFlightActionsContext);
  if (actions == null) {
    throw new Error('useTodoCommentHeartFlight must be used inside TodoCommentHeartFlightProvider');
  }

  return actions;
}

export function useActiveHeartFlight(): ActiveHeartFlight | null {
  return use(ActiveHeartFlightContext);
}

/** 사라진 줄은 재지 못해 답하지 않는다. 그 하트는 뜨지 않는다 */
function measureInWindow(target: ViewRef): Promise<HeartRect> {
  return new Promise((resolve) => {
    target.current?.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}
