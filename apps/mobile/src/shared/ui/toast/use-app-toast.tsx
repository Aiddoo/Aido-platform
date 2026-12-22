import { getUserFacingMessage } from '@src/shared/errors';
import { useIsScreenReaderEnabled } from '@src/shared/hooks/use-is-screen-reader-enabled';
import { t } from '@src/shared/i18n';
import { type ReactNode, use } from 'react';

import { AppToast, type AppToastAction, type AppToastVariant } from './app-toast';
import { getToastDuration, type ToastDuration } from './get-toast-duration';
import { ToastLayersContext } from './toast-layer';

interface ToastOptions {
  description?: string;
  variant?: AppToastVariant;
  /** 글·버튼으로 정한 시간 대신 쓴다 */
  duration?: ToastDuration;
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
  toast: (label: string, options?: ToastOptions) => void;
  success: (label: string, options?: Omit<ToastOptions, 'variant'>) => void;
  warning: (label: string, options?: Omit<ToastOptions, 'variant'>) => void;
  error: (labelOrError: string | Error | undefined, options?: ErrorToastOptions) => void;
}

export function useAppToast(): AppToastActions {
  // 컴파일러는 `use`만 부르는 함수를 훅으로 보지 않아 건너뛴다. 돌려주는 객체를 고정하려고 켠다
  'use memo';
  const layers = use(ToastLayersContext);
  const isScreenReaderEnabled = useIsScreenReaderEnabled();
  if (layers == null) {
    throw new Error('useAppToast는 ToastLayersProvider 안에서 쓴다');
  }

  const toast = (label: string, options?: ToastOptions) => {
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
      options?.duration ??
        getToastDuration({
          hasDescription: options?.description != null && options.description.length > 0,
          hasAction: options?.action != null,
          isScreenReaderEnabled,
        }),
    );
  };

  const success = (label: string, options?: Omit<ToastOptions, 'variant'>) => {
    toast(label, { ...options, variant: 'success' });
  };

  const warning = (label: string, options?: Omit<ToastOptions, 'variant'>) => {
    toast(label, { ...options, variant: 'warning' });
  };

  const error = (labelOrError: string | Error | undefined, options?: ErrorToastOptions) => {
    const message = getToastErrorMessage(labelOrError, options?.fallback);
    toast(message, { ...options, variant: 'danger' });
  };

  return { toast, success, warning, error };
}
