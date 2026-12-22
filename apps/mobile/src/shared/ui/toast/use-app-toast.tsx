import { getUserFacingMessage } from '@src/shared/errors';
import { useIsScreenReaderEnabled } from '@src/shared/hooks/use-is-screen-reader-enabled';
import { t } from '@src/shared/i18n';
import { type ReactNode, use } from 'react';

import { AppToast, type AppToastAction, type AppToastVariant } from './app-toast';
import { getToastDurationMs } from './get-toast-duration';
import { ToastLayersContext } from './toast-layer';

interface ToastOptions {
  description?: string;
  variant?: AppToastVariant;
  action?: AppToastAction;
  icon?: ReactNode;
}

interface ErrorToastOptions extends Omit<ToastOptions, 'variant'> {
  fallback?: string;
}

/** 문자열은 그대로, Error는 사용자 문구일 때만 쓴다. 파싱 오류 등은 폴백 문구로 바꾼다. */
function getToastErrorMessage(
  input: string | Error | undefined,
  fallback = t('errors:fallback'),
): string {
  if (typeof input === 'string') {
    return input.trim() ? input : fallback;
  }

  return getUserFacingMessage(input) ?? fallback;
}

interface AppToastActions {
  /** 돌려준 함수는 그 토스트를 시간이 남아도 닫는다 */
  toast: (label: string, options?: ToastOptions) => () => void;
  success: (label: string, options?: Omit<ToastOptions, 'variant'>) => () => void;
  warning: (label: string, options?: Omit<ToastOptions, 'variant'>) => () => void;
  error: (labelOrError: string | Error | undefined, options?: ErrorToastOptions) => () => void;
}

/** 버튼만 있는 토스트가 떠 있는 시간. 그 버튼을 누를 수 있는 동안 기다리는 일이 토스트와 같은 시간을 쓴다 */
export function useActionToastDurationMs(): number {
  const isScreenReaderEnabled = useIsScreenReaderEnabled();

  return getToastDurationMs({ hasDescription: false, hasAction: true, isScreenReaderEnabled });
}

export function useAppToast(): AppToastActions {
  // 컴파일러는 `use`만 부르는 함수를 훅으로 보지 않아 건너뛴다. 돌려주는 객체를 고정하려고 켠다
  'use memo';
  const layers = use(ToastLayersContext);
  const isScreenReaderEnabled = useIsScreenReaderEnabled();
  if (layers == null) {
    throw new Error('useAppToast는 ToastLayersProvider 안에서 쓴다');
  }

  const toast = (label: string, options?: ToastOptions) =>
    layers.show(
      (toastProps, { isMoved }) => (
        <AppToast
          label={label}
          description={options?.description}
          variant={options?.variant}
          icon={options?.icon}
          action={options?.action}
          isMoved={isMoved}
          toastProps={toastProps}
        />
      ),
      getToastDurationMs({
        hasDescription: options?.description != null && options.description.length > 0,
        hasAction: options?.action != null,
        isScreenReaderEnabled,
      }),
    );

  const success = (label: string, options?: Omit<ToastOptions, 'variant'>) =>
    toast(label, { ...options, variant: 'success' });

  const warning = (label: string, options?: Omit<ToastOptions, 'variant'>) =>
    toast(label, { ...options, variant: 'warning' });

  const error = (labelOrError: string | Error | undefined, options?: ErrorToastOptions) => {
    const message = getToastErrorMessage(labelOrError, options?.fallback);
    return toast(message, { ...options, variant: 'danger' });
  };

  return { toast, success, warning, error };
}
