import { SPEECH_LOCALES } from '@aido/api/vocabulary';
import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import { useTranslation } from '@src/shared/i18n';
import { APP_LOCALES } from '@src/shared/i18n/app-locales';
import { Tabs } from 'heroui-native';
import type { ComponentProps } from 'react';

interface RecognitionLanguageTabsProps extends Omit<
  ComponentProps<typeof Tabs>,
  'value' | 'onValueChange' | 'children'
> {
  value: SpeechLocale;
  onValueChange: (locale: SpeechLocale) => void;
}

export function RecognitionLanguageTabs({
  value,
  onValueChange,
  ...tabsProps
}: RecognitionLanguageTabsProps) {
  const { t } = useTranslation('voice');

  return (
    <Tabs
      {...tabsProps}
      value={value}
      onValueChange={(next) => {
        const locale = SPEECH_LOCALES.find((candidate) => candidate === next);
        if (locale != null) {
          onValueChange(locale);
        }
      }}
    >
      <Tabs.List>
        <Tabs.Indicator />
        <Tabs.Trigger value={APP_LOCALES.ko.speechLocale} testID="recognition-language-ko">
          <Tabs.Label numberOfLines={1}>{t('language.ko')}</Tabs.Label>
        </Tabs.Trigger>
        <Tabs.Trigger value={APP_LOCALES.en.speechLocale} testID="recognition-language-en">
          <Tabs.Label numberOfLines={1}>{t('language.en')}</Tabs.Label>
        </Tabs.Trigger>
      </Tabs.List>
    </Tabs>
  );
}
