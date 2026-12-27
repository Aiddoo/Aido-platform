import { useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useTranslation } from '@src/shared/i18n';
import {
  Box,
  HeartFilledIcon,
  HeartIcon,
  ICON_COUNT_BUTTON_ICON_SIZE,
  IconCountButton,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { range } from 'es-toolkit';
import {
  type ComponentProps,
  type ComponentRef,
  type Ref,
  useEffect,
  useEffectEvent,
  useState,
} from 'react';
import { StyleSheet, type View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { type TodoComment, TodoCommentPolicy } from '../domains/todo-comment.model';

interface TodoCommentLikeButtonProps extends Omit<
  ComponentProps<typeof IconCountButton>,
  'icon' | 'count' | 'countDisplay' | 'accessibilityLabel' | 'onPress'
> {
  comment: TodoComment;
  /** 하트 그림의 자리. 두 번 눌러 날아온 하트가 여기에 내려앉는다 */
  heartRef: Ref<ComponentRef<typeof View>>;
  /** 하나 늘 때마다 하트가 한 번 튄다 */
  popCount: number;
  onChange: (isLiked: boolean) => void;
}

/** 댓글의 좋아요. 켤 때 하트가 튀고 점이 퍼진다. 동작 줄이기에서는 색만 바뀐다 */
export function TodoCommentLikeButton({
  comment,
  heartRef,
  popCount,
  onChange,
  ...props
}: TodoCommentLikeButtonProps) {
  const { t } = useTranslation('todoComment');
  const effectLevel = useEffectLevel();
  const [finishedPopCount, setFinishedPopCount] = useState(popCount);
  const { isLiked } = comment.viewer;
  const heart = <Heart isLiked={isLiked} />;

  return (
    <IconCountButton
      accessibilityRole="button"
      accessibilityLabel={t(isLiked ? 'actions.unlikeWithCount' : 'actions.likeWithCount', {
        count: comment.likeCount,
      })}
      accessibilityState={{ selected: isLiked }}
      testID={`todo-comment-like-${comment.id}`}
      isDisabled={!TodoCommentPolicy.canLikeComment(comment)}
      icon={
        <Box ref={heartRef} collapsable={false}>
          {popCount === finishedPopCount || effectLevel === 'still' ? (
            heart
          ) : (
            <HeartPop key={popCount} onFinish={() => setFinishedPopCount(popCount)}>
              {heart}
            </HeartPop>
          )}
        </Box>
      }
      count={comment.likeCount}
      countDisplay="compact"
      onPress={() => onChange(!isLiked)}
      {...props}
    />
  );
}

function Heart({ isLiked }: { isLiked: boolean }) {
  const size = { width: ICON_COUNT_BUTTON_ICON_SIZE, height: ICON_COUNT_BUTTON_ICON_SIZE };

  if (isLiked) {
    return <HeartFilledIcon {...size} colorClassName="text-danger" />;
  }
  // 옅은 면도 이미 누른 것처럼 보여 누르기 전에는 비워 둔다
  return <HeartIcon {...size} colorClassName="text-muted" faceColorClassName="text-transparent" />;
}

const SQUEEZE = { scale: 0.7, durationMs: 70 } as const;
const REBOUND_SPRING = { mass: 1, stiffness: 520, damping: 12 } as const;

const DOT_COUNT = 7;
const DOT_SIZE_PT = 4;
const DOT_REACH_PT = 20;
/** 점은 하트 바로 바깥에서 나타난다 */
const DOT_START_RATIO = 0.4;
const DOTS_DURATION_MS = 460;

interface HeartPopProps extends Pick<ComponentProps<typeof Animated.View>, 'children'> {
  onFinish: () => void;
}

/** 하트가 작게 눌렸다 튀어 오르고 점 일곱이 퍼진다. 튀는 동안에만 있어 가만히 있는 줄은 움직임 값을 갖지 않는다 */
function HeartPop({ onFinish, children }: HeartPopProps) {
  const scale = useSharedValue(1);
  const spread = useSharedValue(0);
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const dotsStyle = useAnimatedStyle(() => ({
    opacity: 1 - spread.get() * spread.get(),
    transform: [{ scale: DOT_START_RATIO + spread.get() * (1 - DOT_START_RATIO) }],
  }));

  const finish = useEffectEvent(onFinish);

  useEffect(() => {
    const handleFinish = () => finish();
    scale.set(
      withSequence(
        withTiming(SQUEEZE.scale, { duration: SQUEEZE.durationMs }),
        withSpring(1, REBOUND_SPRING),
      ),
    );
    spread.set(
      withTiming(
        1,
        { duration: DOTS_DURATION_MS, easing: Easing.out(Easing.cubic) },
        (isFinished) => {
          if (isFinished) {
            scheduleOnRN(handleFinish);
          }
        },
      ),
    );

    return () => {
      cancelAnimation(scale);
      cancelAnimation(spread);
    };
  }, [scale, spread]);

  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, dotsStyle]}>
        {range(DOT_COUNT).map((index) => {
          const angle = (index / DOT_COUNT) * Math.PI * 2;
          const center = (ICON_COUNT_BUTTON_ICON_SIZE - DOT_SIZE_PT) / 2;
          return (
            <Box
              key={index}
              className={cn(
                'absolute size-1 rounded-full',
                index % 2 === 0 ? 'bg-danger' : 'bg-accent',
              )}
              style={{
                left: center + Math.cos(angle) * DOT_REACH_PT,
                top: center + Math.sin(angle) * DOT_REACH_PT,
              }}
            />
          );
        })}
      </Animated.View>
      <Animated.View style={heartStyle}>{children}</Animated.View>
    </>
  );
}
