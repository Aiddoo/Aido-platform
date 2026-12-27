import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useAppToast } from '@src/shared/ui';

/** 녹음 화면을 닫으며 녹음이 어떻게 되는지 말풍선으로 알린다 */
export function useLeaveVoiceNote(message: string): () => void {
  const toast = useAppToast();
  const goBack = useGoBack({ fallbackHref: '/feed' });

  return useSingleTap(() => {
    toast.toast(message);
    goBack();
  });
}
