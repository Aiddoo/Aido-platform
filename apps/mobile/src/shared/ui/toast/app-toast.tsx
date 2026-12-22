import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { PressableFeedback, Toast } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';
import { FadeIn } from 'react-native-reanimated';

import { Box } from '../box/box';
import type { StyledIcon } from '../icon/create-styled-icon';
import { ToastErrorIcon, ToastWarningIcon } from '../icon/icons';
import { Text } from '../text/text';

export type AppToastVariant = 'default' | 'success' | 'warning' | 'danger';

export interface AppToastAction {
  label: string;
  onPress?: () => void;
}

type ToastRootProps = ComponentProps<typeof Toast>;

interface AppToastProps {
  label: string;
  description?: string;
  variant?: AppToastVariant;
  icon?: ReactNode;
  action?: AppToastAction;
  /** 닫히는 시트에서 이미 보이다 아래 면으로 옮겨 온 토스트. 같은 자리라 다시 내려오지 않는다 */
  isMoved?: boolean;
  toastProps: Omit<ToastRootProps, 'children' | 'className'>;
}

const ICON_SIZE = 20;

/** 행동 버튼 높이가 44pt에 못 미치므로 모양은 두고 눌리는 범위만 위아래로 넓힌다 */
const ACTION_HIT_SLOP = { top: 8, bottom: 8 };

const MOVED_TOAST_ANIMATION = {
  entering: { top: FadeIn.duration(0), bottom: FadeIn.duration(0) },
} satisfies ToastRootProps['animation'];

/** 끝난 일은 글만 보이고, 안 됐거나 할 일이 남았을 때만 아이콘을 둔다 */
const VARIANT_ICONS = {
  default: null,
  success: null,
  warning: { Icon: ToastWarningIcon, colorClassName: 'text-warning' },
  danger: { Icon: ToastErrorIcon, colorClassName: 'text-error' },
} as const satisfies Record<AppToastVariant, { Icon: StyledIcon; colorClassName: string } | null>;

export function AppToast({
  label,
  description,
  variant = 'default',
  icon,
  action,
  isMoved = false,
  toastProps,
}: AppToastProps) {
  const fontScaledSize = useFontScaledSize();
  const variantIcon = VARIANT_ICONS[variant];
  const iconSize = fontScaledSize(ICON_SIZE);
  const resolvedIcon =
    icon ??
    (variantIcon == null ? null : (
      <variantIcon.Icon
        width={iconSize}
        height={iconSize}
        colorClassName={variantIcon.colorClassName}
      />
    ));

  return (
    <Toast
      {...toastProps}
      {...(isMoved && { animation: MOVED_TOAST_ANIMATION })}
      className="bg-transparent p-0"
    >
      <Box className="flex-row items-center gap-3 rounded-4xl bg-gray-8/80 px-4 py-4 dark:bg-gray-3/80">
        {resolvedIcon && <Box className="shrink-0">{resolvedIcon}</Box>}

        <Box className="flex-1">
          <Text
            size="b2"
            weight="medium"
            lineBreakStrategyIOS="hangul-word"
            className="text-white dark:text-gray-9"
          >
            {label}
          </Text>
          {description != null && description.length > 0 && (
            <Text
              size="b3"
              lineBreakStrategyIOS="hangul-word"
              className="text-gray-3 dark:text-gray-7"
            >
              {description}
            </Text>
          )}
        </Box>

        {action && (
          <PressableFeedback
            accessibilityRole="button"
            hitSlop={ACTION_HIT_SLOP}
            onPress={() => {
              action.onPress?.();
              toastProps.hide();
            }}
            className="shrink-0 rounded-4xl bg-gray-6 px-3 py-1.5 dark:bg-gray-4"
          >
            <Text size="b4" weight="medium" className="text-white dark:text-gray-9">
              {action.label}
            </Text>
          </PressableFeedback>
        )}
      </Box>
    </Toast>
  );
}
