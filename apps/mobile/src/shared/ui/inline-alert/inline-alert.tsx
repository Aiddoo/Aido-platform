import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { cn } from '@src/shared/utils/cn';
import { Alert, CloseButton, PressableFeedback } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

import { Box } from '../box/box';
import { CloseIcon } from '../icon/icons';
import { getTouchTargetInset } from '../touch-target/touch-target';

const CLOSE_ICON_SIZE = 20;
/** 닫기 버튼(size-5)은 작게 그리고 손가락 닿는 자리는 44로 맞춘다 */
const CLOSE_BUTTON_SIZE = 20;
const CLOSE_HIT_SLOP = getTouchTargetInset(CLOSE_BUTTON_SIZE);
// 매개변수 기본값에 JSX를 바로 쓰면 React Compiler가 이 컴포넌트를 건너뛴다
const DEFAULT_IMAGE = <Alert.Indicator />;

interface InlineAlertBaseProps extends Omit<
  ComponentProps<typeof Alert>,
  'children' | 'status' | 'className'
> {
  className?: string | undefined;
  status?: Exclude<ComponentProps<typeof Alert>['status'], 'success' | 'warning' | undefined>;
  /** 강조 단어가 있으면 글자 조각을 넘긴다. 한 문장 안내는 비우고 description만 쓴다 */
  title?: ReactNode;
  description?: string | undefined;
  /** 제목 앞 그림. 넘기지 않으면 상태에 맞는 기본 표시, null이면 표시 없음 */
  image?: ReactNode;
  /** 설명 아래 행동. 버튼 같은 눌리는 요소 */
  action?: ReactNode;
  /** 넘기면 닫기 버튼을 그린다. 이 안내를 다시 보이지 않게 하는 일은 부르는 쪽이 한다 */
  onDismiss?: () => void;
  /** 닫기 버튼 스크린 리더 이름. 기본은 "닫기" */
  dismissLabel?: string;
}

/** `onPress`를 넘기면 닫기 버튼을 뺀 자리 전체가 눌리므로 스크린 리더 이름도 함께 받는다 */
type InlineAlertPressProps =
  | { onPress: () => void; pressLabel: string }
  | { onPress?: undefined; pressLabel?: undefined };

type InlineAlertProps = InlineAlertBaseProps & InlineAlertPressProps;

/** 특정 버튼을 가리키는 말풍선은 `CoachmarkPopover`가 맡고 그 밖의 인라인 안내는 이 부품으로 한다 */
export function InlineAlert({
  title,
  description,
  image = DEFAULT_IMAGE,
  action,
  onPress,
  pressLabel,
  onDismiss,
  dismissLabel,
  className,
  ...props
}: InlineAlertProps) {
  const { t } = useTranslation('common');
  const fontScaledSize = useFontScaledSize();

  const contents = (
    <Alert.Content>
      {title != null && (
        <Alert.Title
          lineBreakStrategyIOS="hangul-word"
          textBreakStrategy="highQuality"
          className="font-semibold text-b3"
        >
          {title}
        </Alert.Title>
      )}
      {description != null && (
        <Alert.Description lineBreakStrategyIOS="hangul-word" textBreakStrategy="highQuality">
          {description}
        </Alert.Description>
      )}
      {action != null && <Box className="mt-2 self-start">{action}</Box>}
    </Alert.Content>
  );

  return (
    <Alert className={cn('items-center rounded-field px-4 py-3.5', className)} {...props}>
      {onPress == null ? (
        <>
          {image}
          {contents}
        </>
      ) : (
        <PressableFeedback
          accessibilityRole="button"
          accessibilityLabel={pressLabel}
          onPress={onPress}
          className="flex-1 flex-row items-center gap-3"
        >
          {image}
          {contents}
        </PressableFeedback>
      )}
      {onDismiss != null && (
        <CloseButton
          variant="ghost"
          className="size-5"
          hitSlop={CLOSE_HIT_SLOP}
          aria-label={dismissLabel ?? t('actions.close')}
          onPress={onDismiss}
        >
          <CloseIcon
            width={fontScaledSize(CLOSE_ICON_SIZE)}
            height={fontScaledSize(CLOSE_ICON_SIZE)}
            colorClassName="text-muted"
          />
        </CloseButton>
      )}
    </Alert>
  );
}
