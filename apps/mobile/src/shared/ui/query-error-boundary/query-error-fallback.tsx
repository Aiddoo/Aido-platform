import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { cn } from '@src/shared/utils/cn';
import type { Href } from 'expo-router';
import { LinkButton } from 'heroui-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { HStack } from '../h-stack/h-stack';
import { RefreshIcon } from '../icon/icons';
import { ErrorIllustration } from '../illustration/illustration';
import { Result } from '../result/result';
import type { ResultProps } from '../result/result.types';
import { Text } from '../text/text';
import { getTextMetrics } from '../text/text-metrics';
import { getTouchTargetInset } from '../touch-target/touch-target';
import { QueryErrorActions, useRetryPress } from './query-error-actions';
import type { QueryErrorFallbackProps as BoundaryFallbackProps } from './query-error-boundary';
import { useMainFailure, useQueryErrorGroup } from './query-error-group';

interface QueryErrorFallbackProps
  extends
    Pick<BoundaryFallbackProps, 'reset'>,
    Pick<ResultProps, 'button' | 'description' | 'placement' | 'offsetTop' | 'className'> {
  /** 무엇을 못 불러왔는지 알리는 제목. 없으면 "문제가 생겼어요" */
  title?: string;
  /** 시트 안에서는 먼저 닫고 받은 href로 간다 */
  onInquiry?: (href: Href) => void;
}

/** 404처럼 예상한 상태는 기능 fallback이 "없음" 안내를 따로 그린다 */
export function QueryErrorFallback({
  reset,
  title,
  description,
  onInquiry,
  button,
  placement,
  ...props
}: QueryErrorFallbackProps) {
  const { t } = useTranslation('common');
  useMainFailure();

  return (
    <Result
      icon={<ErrorIllustration size={placement === 'inline' ? 'block' : 'screen'} />}
      placement={placement}
      title={title ?? t('errorBoundary.title')}
      description={description ?? t('errorBoundary.description')}
      button={
        button ?? (
          <QueryErrorActions testID="query-error-retry" onRetry={reset} onInquiry={onInquiry} />
        )
      }
      {...props}
    />
  );
}

interface QueryErrorFallbackInlineProps extends Pick<BoundaryFallbackProps, 'reset'> {
  message: string;
  /** 줄의 여백·배경·높이. 줄을 감싸는 자리마다 다르다 */
  className?: string;
  style?: StyleProp<ViewStyle>;
}

/** 본문이 아닌 조각의 한 줄 안내. 같은 `QueryErrorGroup`의 본문이 실패하면 본문 안내 하나로 충분해 비운다 */
function QueryErrorFallbackInline({
  message,
  reset,
  className,
  style,
}: QueryErrorFallbackInlineProps) {
  const isMainFailed = useQueryErrorGroup()?.isMainFailed ?? false;

  if (isMainFailed) {
    return null;
  }

  return (
    <HStack
      gap={8}
      align="center"
      justify="center"
      className={cn('flex-wrap content-center', className)}
      style={style}
    >
      <Text
        size="b4"
        color="muted"
        align="center"
        className="shrink"
        textBreakStrategy="highQuality"
      >
        {message}
      </Text>
      <QueryErrorFallbackInlineRetryButton onPress={reset} />
    </HStack>
  );
}
QueryErrorFallback.Inline = QueryErrorFallbackInline;

const RETRY_ICON_SIZE = 14;
const RETRY_TEXT_SIZE = 'b4';

interface QueryErrorFallbackInlineRetryButtonProps {
  onPress: () => void;
  /** 옆에 안내 글이 없어 "다시 시도"만으로 무엇인지 알 수 없을 때 읽을 말 */
  accessibilityLabel?: string;
}

/** 안내 글보다 무겁지 않게 바탕 없이 글자와 화살표만 둔다. 누르는 자리는 44로 넓힌다 */
function QueryErrorFallbackInlineRetryButton({
  onPress,
  accessibilityLabel,
}: QueryErrorFallbackInlineRetryButtonProps) {
  const { t } = useTranslation('common');
  const { fontScale } = useFontScale();
  const fontScaledSize = useFontScaledSize();
  const retry = useRetryPress(onPress);
  const verticalHitSlop = getTouchTargetInset(
    getTextMetrics(RETRY_TEXT_SIZE, fontScale).lineHeight,
  );

  return (
    <LinkButton
      className="gap-1"
      accessibilityLabel={accessibilityLabel}
      hitSlop={{ top: verticalHitSlop, bottom: verticalHitSlop, left: 8, right: 8 }}
      onPress={retry}
    >
      <RefreshIcon
        width={fontScaledSize(RETRY_ICON_SIZE)}
        height={fontScaledSize(RETRY_ICON_SIZE)}
        colorClassName="text-foreground"
      />
      <Text size={RETRY_TEXT_SIZE} weight="semibold" color="accent">
        {t('actions.retry')}
      </Text>
    </LinkButton>
  );
}
QueryErrorFallback.InlineRetryButton = QueryErrorFallbackInlineRetryButton;

/** 실패하면 아무것도 그리지 않는 값 조각(설정 줄 끝 값·개수 배지)의 fallback. 오류 보고는 경계가 한다 */
function QueryErrorFallbackHidden() {
  return null;
}
QueryErrorFallback.Hidden = QueryErrorFallbackHidden;
