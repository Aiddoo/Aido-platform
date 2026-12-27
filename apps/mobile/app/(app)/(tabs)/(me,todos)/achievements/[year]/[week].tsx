import { WeeklyAchievementCertificate } from '@src/features/insights/achievement/components/weekly-achievement-certificate';
import { useAchievementWeek } from '@src/features/insights/achievement/hooks/use-achievement-params';
import { achievementParamsSchema } from '@src/features/insights/achievement/schemas/achievement-params.schema';
import { useRouteParamsOrRedirect } from '@src/shared/hooks/use-route-params-or-redirect';
import { useTranslation } from '@src/shared/i18n';
import { QueryErrorBoundary, ReadableContent, SafeAreaScrollView } from '@src/shared/ui';
import { Stack } from 'expo-router';
import { Suspense } from 'react';

export default function AchievementDetailRoute() {
  const route = useRouteParamsOrRedirect(achievementParamsSchema, {
    fallbackHref: '/achievements',
  });

  if (route.redirect != null) {
    return route.redirect;
  }

  return <AchievementDetailScreen />;
}

function AchievementDetailScreen() {
  const { t } = useTranslation('achievement');

  const [{ year, week }] = useAchievementWeek();

  return (
    <>
      <Stack.Screen options={{ title: t('titles.detail') }} />

      <SafeAreaScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
      >
        <ReadableContent className="grow justify-center px-4">
          <QueryErrorBoundary
            resetKeys={[year, week]}
            fallback={WeeklyAchievementCertificate.Error}
          >
            <Suspense fallback={<WeeklyAchievementCertificate.Loading />}>
              <WeeklyAchievementCertificate />
            </Suspense>
          </QueryErrorBoundary>
        </ReadableContent>
      </SafeAreaScrollView>
    </>
  );
}
