import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { Button, Toast } from 'heroui-native';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import { FadeIn } from 'react-native-reanimated';

import { Box } from '../box/box';
import { HStack } from '../h-stack/h-stack';
import type { StyledIcon } from '../icon/create-styled-icon';
import { ToastErrorIcon, ToastWarningIcon } from '../icon/icons';
import { getTouchTargetInset } from '../touch-target/touch-target';
import { VStack } from '../v-stack/v-stack';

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

const ICON_SIZE = 18;

const ACTION_MIN_HEIGHT = 32;
const ACTION_HIT_SLOP = getTouchTargetInset(ACTION_MIN_HEIGHT);

/** 스크린리더에서는 밀어서 닫을 수 없어 글에 닫기 동작을 둔다 */
const DISMISS_ACTION = 'dismiss';

const MOVED_TOAST_ANIMATION = {
  entering: { top: FadeIn.duration(0), bottom: FadeIn.duration(0) },
} satisfies ToastRootProps['animation'];

/** 끝난 일은 글만 보이고, 안 됐거나 할 일이 남았을 때만 아이콘을 둔다 */
const VARIANT_ICONS = {
  default: null,
  success: null,
  warning: { Icon: ToastWarningIcon, colorClassName: 'text-warning' },
  danger: { Icon: ToastErrorIcon, colorClassName: 'text-danger-soft-foreground' },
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
  const { t } = useTranslation('common');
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
      className="max-w-full self-center overflow-visible bg-transparent p-0 shadow-none"
    >
      <AppToast.Surface>
        <HStack
          gap={8}
          align="center"
          accessible
          accessibilityActions={[{ name: DISMISS_ACTION, label: t('actions.close') }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === DISMISS_ACTION) {
              toastProps.hide();
            }
          }}
          className="shrink py-1"
        >
          {resolvedIcon != null && <Box className="shrink-0">{resolvedIcon}</Box>}

          <VStack gap={1} className="shrink">
            <Toast.Title lineBreakStrategyIOS="hangul-word" className="font-semibold">
              {label}
            </Toast.Title>
            {description != null && description.length > 0 && (
              <Toast.Description lineBreakStrategyIOS="hangul-word">
                {description}
              </Toast.Description>
            )}
          </VStack>
        </HStack>

        {action && (
          <Toast.Action
            variant="secondary"
            hitSlop={ACTION_HIT_SLOP}
            onPress={() => {
              action.onPress?.();
              toastProps.hide();
            }}
            className="-mr-3 ml-auto h-auto min-h-8 rounded-full bg-accent-soft px-3"
          >
            <Button.Label className="font-semibold">{action.label}</Button.Label>
          </Toast.Action>
        )}
      </AppToast.Surface>
    </Toast>
  );
}

/** 토스트의 면. heroui 글자 자리는 띄운 토스트 안에서만 그려져, 새 기능 소개의 예시 장면은 이 면에 글자를 따로 얹는다 */
function AppToastSurface({ children }: PropsWithChildren) {
  return (
    // 버튼은 글과 한 줄에 들어가지 않으면 아래로 내려간다. heroui의 shadow-overlay는 흰 면 위에서 보이지 않아 그림자를 따로 준다
    <Box className="min-h-11 flex-row flex-wrap items-center gap-x-3 rounded-3xl border border-separator bg-overlay px-4.5 py-1.5 shadow-[0px_6px_24px_rgba(0,0,0,0.12)] dark:shadow-[0px_6px_24px_rgba(0,0,0,0.5)]">
      {children}
    </Box>
  );
}
AppToast.Surface = AppToastSurface;
