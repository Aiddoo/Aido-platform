import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { FlagIcon } from '@src/shared/ui';

const FLAG_SIZE = 16;

/** 녹음하며 중요 표시한 문장이라는 표시. 전체 글과 핵심 포인트가 함께 쓴다 */
export function BookmarkFlag() {
  const { t } = useTranslation('voiceNote');
  const size = useFontScaledSize()(FLAG_SIZE);

  return (
    <FlagIcon
      width={size}
      height={size}
      colorClassName="text-foreground"
      accessibilityLabel={t('captions.marked')}
    />
  );
}
