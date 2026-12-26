import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { Box, H3, ShareIcon, Text, TextSkeleton, VStack } from '@src/shared/ui';
import { PressableFeedback } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

export function Certificate({ subtitle, children }: { subtitle?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation('achievement');

  return (
    <Box className="overflow-hidden rounded-field bg-surface p-3">
      <CertificateBorder>
        <Box className="px-5 pt-7 pb-5">
          <VStack align="center" gap={4}>
            <Text size="e1" color="accent" className="tracking-widest">
              {t('card.eyebrow')}
            </Text>
            <H3 align="center" className="tracking-wider">
              {t('card.title')}
            </H3>
            {subtitle}
          </VStack>
          {children}
        </Box>
      </CertificateBorder>
    </Box>
  );
}

function CertificateOrnament() {
  return (
    <Text color="accent" align="center">
      {'── ✦ ──'}
    </Text>
  );
}
Certificate.Ornament = CertificateOrnament;

/** 상장 그림에 찍히지 않게 상장 밖에 둔다 */
function CertificateShareButton(
  props: Pick<ComponentProps<typeof PressableFeedback>, 'isDisabled' | 'onPress'>,
) {
  const { t } = useTranslation('achievement');
  const fontScaledSize = useFontScaledSize();

  return (
    <PressableFeedback
      accessibilityRole="button"
      className="min-h-11 flex-row items-center gap-1.5 self-end px-1"
      {...props}
    >
      <Text size="b3" color="muted">
        {t('card.share')}
      </Text>
      <ShareIcon
        width={fontScaledSize(16)}
        height={fontScaledSize(16)}
        colorClassName="text-muted"
        faceColorClassName="text-accent-face-muted"
      />
    </PressableFeedback>
  );
}
Certificate.ShareButton = CertificateShareButton;

function CertificateShareButtonLoading() {
  return (
    <Box className="min-h-11 justify-center self-end px-1">
      <TextSkeleton size="b3" className="w-16" />
    </Box>
  );
}
CertificateShareButton.Loading = CertificateShareButtonLoading;

function CertificateBorder({ children }: { children: ReactNode }) {
  return (
    <Box className="relative">
      <Box className="absolute inset-[1.25px] rounded-[2px] border-[1.5px] border-accent/60" />
      <Box className="absolute inset-[6.75px] rounded-[1px] border-[0.5px] border-accent/35" />
      <Box className="m-2">{children}</Box>
    </Box>
  );
}
