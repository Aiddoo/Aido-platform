import { CatBadgeBottomSheet } from '@src/features/insights/achievement/components/cat-badge-bottom-sheet';
import { catBadgeParamsSchema } from '@src/features/insights/achievement/schemas/achievement-params.schema';
import { useRouteParamsOrRedirect } from '@src/shared/hooks/use-route-params-or-redirect';
import { SheetRouteScreen } from '@src/shared/ui';

export default function CatBadgeSheetRoute() {
  const route = useRouteParamsOrRedirect(catBadgeParamsSchema, { fallbackHref: '/achievements' });

  if (route.redirect != null) {
    return route.redirect;
  }

  return (
    <SheetRouteScreen>
      <CatBadgeBottomSheet />
    </SheetRouteScreen>
  );
}
