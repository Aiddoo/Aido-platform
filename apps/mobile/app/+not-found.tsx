import { useGoBack } from '@src/shared/hooks/use-go-back';
import { useTranslation } from '@src/shared/i18n';
import { Result, StyledSafeAreaView, SearchIllustration } from '@src/shared/ui';

export default function NotFoundScreen() {
  const goBack = useGoBack({ fallbackHref: '/feed' });

  const { t } = useTranslation();

  return (
    <StyledSafeAreaView className="flex-1 bg-background">
      <Result
        icon={<SearchIllustration />}
        title={t('notFound.title')}
        description={t('notFound.description')}
        button={<Result.Button onPress={goBack}>{t('actions.goBack')}</Result.Button>}
      />
    </StyledSafeAreaView>
  );
}
