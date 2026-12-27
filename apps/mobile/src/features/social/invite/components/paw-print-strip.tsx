import { useEffectLevel } from '@src/shared/hooks/use-effect-level';
import { useResolvedColor } from '@src/shared/hooks/use-resolved-color';
import { useTranslation } from '@src/shared/i18n';
import { Box, FishIcon, getScallopedPath, HStack, PawIcon, ScallopedShape } from '@src/shared/ui';
import { range } from 'es-toolkit';
import { Skeleton } from 'heroui-native';
import type { ComponentProps } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { G, Path } from 'react-native-svg';

import type { PawPrintCell } from '../utils/invite-paw-print-board.geometry';
import type { PawPrintCellState } from '../utils/invite-paw-print-board.view-model';

const THREAD_WIDTH = 3;
const PAW_SIZE_RATIO = 0.6;
const FISH_SIZE_RATIO = { width: 0.6, height: 0.34 } as const;
/** 곧 찍힐 칸의 점선. 100×100 좌표이고, 선이 칸 밖으로 나가지 않게 조금 줄인다 */
const WAITING_LINE = { width: 6, dashes: '11 9', scale: 0.92, center: 50 } as const;
const SCALLOPED_PATH = getScallopedPath();

const STAMP_STAGGER_MS = 160;
const STAMP_FADE_MS = 60;
const STAMP_SPRING = { mass: 1, stiffness: 520, damping: 20 } as const;
const STAMP_START = { scale: 1.34, rotate: '-22deg' } as const;

interface PawPrintStripProps extends Omit<ComponentProps<typeof HStack>, 'children'> {
  cells: readonly PawPrintCell[];
  /** 칸 지름(pt) */
  cellSize: number;
}

/** 실 한 가닥에 꿰인 발자국 한 줄 */
export function PawPrintStrip({ cells, cellSize, ...props }: PawPrintStripProps) {
  return (
    <HStack justify="between" {...props}>
      <Box
        className="absolute rounded-full bg-thread"
        style={{
          left: cellSize / 2,
          right: cellSize / 2,
          top: (cellSize - THREAD_WIDTH) / 2,
          height: THREAD_WIDTH,
        }}
      />
      {cells.map((cell) => (
        <PawPrintStrip.Item key={cell.index} cell={cell} size={cellSize} />
      ))}
    </HStack>
  );
}

const STATE_LABEL_KEYS = {
  stamped: 'pawPrintBoard.state.stamped',
  waiting: 'pawPrintBoard.state.waiting',
  empty: 'pawPrintBoard.state.empty',
  milestone: 'pawPrintBoard.state.milestone',
} as const satisfies Record<PawPrintCellState, string>;

interface PawPrintStripItemProps {
  cell: PawPrintCell;
  size: number;
}

function PawPrintStripItem({ cell, size }: PawPrintStripItemProps) {
  const { t } = useTranslation('invite');
  const effectLevel = useEffectLevel();
  const stampOrder = effectLevel === 'still' ? null : cell.newOrder;

  return (
    <Box
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('pawPrintBoard.cellLabel', {
        number: cell.index + 1,
        state: t(STATE_LABEL_KEYS[cell.state]),
      })}
      style={{ width: size, height: size }}
    >
      {stampOrder == null ? (
        <PawPrint state={cell.state} size={size} />
      ) : (
        <>
          <PawPrint state="empty" size={size} />
          <Animated.View entering={createStampEntering(stampOrder)} style={StyleSheet.absoluteFill}>
            <PawPrint state={cell.state} size={size} />
          </Animated.View>
        </>
      )}
    </Box>
  );
}
PawPrintStrip.Item = PawPrintStripItem;

/** 크게 떠 있던 발자국이 앞 발자국보다 조금 늦게 제자리에 눌린다 */
function createStampEntering(order: number) {
  const delayMs = order * STAMP_STAGGER_MS;

  return () => {
    'worklet';
    return {
      initialValues: {
        opacity: 0,
        transform: [{ scale: STAMP_START.scale }, { rotate: STAMP_START.rotate }],
      },
      animations: {
        opacity: withDelay(delayMs, withTiming(1, { duration: STAMP_FADE_MS })),
        transform: [
          { scale: withDelay(delayMs, withSpring(1, STAMP_SPRING)) },
          { rotate: withDelay(delayMs, withSpring('0deg', STAMP_SPRING)) },
        ],
      },
    };
  };
}

/** 찍힌 칸, 곧 찍힐 칸, 빈 칸이 색과 모양으로 함께 다르다 */
const PAW_PRINT_STYLE = {
  stamped: { shape: 'text-accent', mark: 'text-accent-foreground' },
  waiting: { shape: 'text-surface', mark: 'text-accent' },
  empty: { shape: 'text-track', mark: 'text-outline/60' },
  milestone: { shape: 'text-accent-soft', mark: 'text-accent-soft-foreground' },
} as const satisfies Record<PawPrintCellState, Record<'shape' | 'mark', `text-${string}`>>;

function PawPrint({ state, size }: { state: PawPrintCellState; size: number }) {
  const style = PAW_PRINT_STYLE[state];
  const shapeColor = useResolvedColor(style.shape);
  const lineColor = useResolvedColor('text-accent');

  return (
    <Box>
      <ScallopedShape size={size} color={shapeColor}>
        {state === 'waiting' && (
          <G origin={`${WAITING_LINE.center}, ${WAITING_LINE.center}`} scale={WAITING_LINE.scale}>
            <Path
              d={SCALLOPED_PATH}
              fill="none"
              stroke={lineColor}
              strokeWidth={WAITING_LINE.width}
              strokeDasharray={WAITING_LINE.dashes}
              strokeLinecap="round"
            />
          </G>
        )}
      </ScallopedShape>
      <Box className="absolute inset-0 items-center justify-center">
        {state === 'milestone' ? (
          <FishIcon
            width={size * FISH_SIZE_RATIO.width}
            height={size * FISH_SIZE_RATIO.height}
            colorClassName={style.mark}
          />
        ) : (
          <PawIcon
            width={size * PAW_SIZE_RATIO}
            height={size * PAW_SIZE_RATIO}
            colorClassName={style.mark}
          />
        )}
      </Box>
    </Box>
  );
}

interface PawPrintStripLoadingProps {
  count: number;
  cellSize: number;
}

function PawPrintStripLoading({ count, cellSize }: PawPrintStripLoadingProps) {
  return (
    <HStack justify="between">
      {range(count).map((index) => (
        <Skeleton
          key={index}
          className="rounded-full"
          style={{ width: cellSize, height: cellSize }}
        />
      ))}
    </HStack>
  );
}
PawPrintStrip.Loading = PawPrintStripLoading;
