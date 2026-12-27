import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useTranslation } from '@src/shared/i18n';
import { Result, StyledSafeAreaView, Button } from '@src/shared/ui';

export default function NotFoundScreen() {
  const goBack = useGoBack({ fallbackHref: '/feed' });

  const { t } = useTranslation();

  return (
    <StyledSafeAreaView className="flex-1 bg-background">
      <Result
        pose="disconnected"
        title={t('notFound.title')}
        button={<Button onPress={goBack}>{t('actions.goBack')}</Button>}
      />
    </StyledSafeAreaView>
  );
}
