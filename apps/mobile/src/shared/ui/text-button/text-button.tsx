import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { cn } from '@src/shared/utils/cn';
import { LinkButton } from 'heroui-native';

import { ArrowRightIcon } from '../icon/icons';
import { Text } from '../text/text';
import { getTextMetrics } from '../text/text-metrics';
import { getTouchTargetInset } from '../touch-target/touch-target';
import type { TextButtonProps } from './text-button.types';

const TEXT_SIZES = { sm: 'b4', md: 'b3' } as const;
const ARROW_SIZES = { sm: 14, md: 16 } as const;

/** 가로는 글자 폭이 대개 44를 넘고 옆 글자 버튼과 겹치지 않게 조금만 넓힌다. 위아래는 아래에서 44 이상으로 올린다 */
const DEFAULT_HIT_SLOP = { top: 12, bottom: 12, left: 8, right: 8 };

export function TextButton({
  children,
  size = 'md',
  variant,
  tone = 'neutral',
  isDisabled = false,
  hitSlop,
  className,
  ...props
}: TextButtonProps) {
  const fontScaledSize = useFontScaledSize();
  const { fontScale } = useFontScale();
  const arrowColorClassName = tone === 'onSky' ? 'text-on-sky' : 'text-muted';
  const arrowSize = fontScaledSize(ARROW_SIZES[size]);
  // 글자 줄 높이만큼만 눌려 44pt에 못 미치므로 지금 글꼴 단계의 줄 높이로 위아래를 채운다
  const minVerticalHitSlop = getTouchTargetInset(
    getTextMetrics(TEXT_SIZES[size], fontScale).lineHeight,
  );
  const hitSlopInsets =
    typeof hitSlop === 'number'
      ? { top: hitSlop, bottom: hitSlop, left: hitSlop, right: hitSlop }
      : { ...DEFAULT_HIT_SLOP, ...hitSlop };

  return (
    <LinkButton
      isDisabled={isDisabled}
      hitSlop={{
        ...hitSlopInsets,
        top: Math.max(hitSlopInsets.top ?? 0, minVerticalHitSlop),
        bottom: Math.max(hitSlopInsets.bottom ?? 0, minVerticalHitSlop),
      }}
      className={cn('gap-1', className)}
      {...props}
    >
      {/* heroui 라벨에는 앱 크기와 글자색을 함께 줄 수 없어 우리 글자를 쓴다 */}
      <Text
        size={TEXT_SIZES[size]}
        weight="semibold"
        color={tone === 'onSky' ? 'onSky' : 'muted'}
        underline={variant === 'underline'}
        className="shrink"
      >
        {children}
      </Text>
      {variant === 'arrow' && (
        <ArrowRightIcon width={arrowSize} height={arrowSize} colorClassName={arrowColorClassName} />
      )}
    </LinkButton>
  );
}
