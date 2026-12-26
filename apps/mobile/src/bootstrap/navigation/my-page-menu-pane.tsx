import { AppVersionMenuRow } from '@src/features/app-config/app-version/components/app-version-menu-row';
import { WhatsNewMenuRow } from '@src/features/app-config/whats-new/components/whats-new-menu-row';
import { AccessTierChip } from '@src/features/billing/subscription/components/access-tier-chip';
import { PlanSummary } from '@src/features/billing/subscription/components/plan-summary';
import { SubscriptionMenuRow } from '@src/features/billing/subscription/components/subscription-menu-row';
import { AppIconValue } from '@src/features/device/app-icon/components/app-icon-value';
import { AccountActionButtons } from '@src/features/identity/auth/components/account-action-buttons';
import { MyPageMenuRow } from '@src/features/identity/user/components/my-page-menu-row';
import { MyPagePaneLayout } from '@src/features/identity/user/components/my-page-pane-layout';
import { ProfileRow } from '@src/features/identity/user/components/profile-row';
import { MyPageMenuNavigationProvider } from '@src/features/identity/user/hooks/use-my-page-menu-navigation';
import { MemoExportRow } from '@src/features/notes/memo/components/memo-export-row';
import { useHasExportableMemo } from '@src/features/notes/memo/hooks/use-has-exportable-memo';
import { PushStatusValue } from '@src/features/notification/components/push-status-value';
import { ActiveTodoImportValue } from '@src/features/planning/todo-import/components/active-todo-import-value';
import { FriendCountValue } from '@src/features/social/friend/components/friend-count-value';
import { InviteRewardButton } from '@src/features/social/invite/components/invite-reward-button';
import { useIsInviteAvailable } from '@src/features/social/invite/hooks/use-is-invite-available';
import { useTrack } from '@src/shared/analytics';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import { APP_LOCALES } from '@src/shared/i18n/app-locales';
import type { FontScale } from '@src/shared/preferences/font-scale.preference';
import type { ThemeMode } from '@src/shared/preferences/theme-mode.preference';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { useLanguage } from '@src/shared/providers/language-provider';
import { useAppTheme } from '@src/shared/providers/theme-provider';
import {
  BadgeDuoIcon,
  BellDuoIcon,
  BlockedDuoIcon,
  CalendarImportDuoIcon,
  CategoryDuoIcon,
  AppIconDuoIcon,
  FontSizeDuoIcon,
  FriendsDuoIcon,
  H3,
  InquiryDuoIcon,
  LanguageDuoIcon,
  QueryErrorBoundary,
  ReportDuoIcon,
  SettingsListGroup,
  Spacing,
  TermsDuoIcon,
  ThemeDuoIcon,
  usePaneSizeClass,
  VoiceDuoIcon,
  VStack,
} from '@src/shared/ui';
import { Suspense } from 'react';

/** 좁은 화면은 마이 탭 첫 화면이, 넓은 화면은 마이 탭 화면마다 왼쪽 칸이 그린다 */
export function MyPageMenuPane() {
  const { t } = useTranslation(['user', 'settings', 'todoImport']);
  const { trackEvent } = useTrack();
  const isInviteAvailable = useIsInviteAvailable();
  const hasExportableMemo = useHasExportableMemo();
  const isCompact = usePaneSizeClass() === 'compact';

  // 메뉴 이동처럼 연타 가드를 걸어 이동이 한 번인 연타를 한 번만 센다
  const trackTodoImportEntryTap = useSingleTap(() =>
    trackEvent('todo_import_entry_tapped', { source: 'mypage' }),
  );

  return (
    <MyPageMenuNavigationProvider>
      <MyPagePaneLayout>
        {/* 넓은 화면은 헤더를 전체 폭으로 두어 제목이 헤더에 있다 */}
        {isCompact && <H3>{t('mypage.header')}</H3>}
        <Spacing size={16} />

        <VStack gap={12}>
          <QueryErrorBoundary fallback={ProfileRow.Error}>
            <Suspense fallback={<ProfileRow.Loading />}>
              <ProfileRow tierChip={<AccessTierChip className="shrink-0 self-center" />} />
            </Suspense>
          </QueryErrorBoundary>

          <SettingsListGroup label={t('mypage.sections.records')}>
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={BadgeDuoIcon} />}
              label={t('mypage.items.achievements')}
              pathname="/achievements"
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={ReportDuoIcon} />}
              label={t('mypage.items.aiReports')}
              pathname="/reports"
            />
          </SettingsListGroup>

          <QueryErrorBoundary fallback={PlanSummary.Error}>
            <Suspense fallback={<PlanSummary.Loading />}>
              <PlanSummary />
            </Suspense>
          </QueryErrorBoundary>

          <SettingsListGroup label={t('mypage.sections.todos')}>
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={CategoryDuoIcon} />}
              label={t('mypage.items.categories')}
              pathname="/settings/category-settings"
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={BellDuoIcon} />}
              label={t('mypage.items.notifications')}
              pathname="/settings/notifications"
              value={<PushStatusValue />}
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={CalendarImportDuoIcon} />}
              label={t('todoImport:entry.menu')}
              pathname="/todo-import"
              value={<ActiveTodoImportValue />}
              onPress={trackTodoImportEntryTap}
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={VoiceDuoIcon} />}
              label={t('settings:titles.voiceStorage')}
              pathname="/settings/voice-storage"
            />
            {hasExportableMemo && (
              <>
                <SettingsListGroup.Separator />
                <MemoExportRow />
              </>
            )}
          </SettingsListGroup>

          {/* 사용 가능 여부를 모르거나 묻지 못했으면 카드를 그리지 않아 꺼진 기능의 스켈레톤·오류가 번쩍이지 않는다 */}
          {isInviteAvailable && (
            <QueryErrorBoundary fallback={InviteRewardButton.Error}>
              <Suspense fallback={<InviteRewardButton.Loading />}>
                <InviteRewardButton />
              </Suspense>
            </QueryErrorBoundary>
          )}

          <SettingsListGroup label={t('mypage.sections.friends')}>
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={FriendsDuoIcon} />}
              label={t('mypage.items.friends')}
              pathname="/friends"
              value={<FriendCountValue />}
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={BlockedDuoIcon} />}
              label={t('mypage.items.blockedUsers')}
              pathname="/settings/blocked-users"
            />
          </SettingsListGroup>

          <SettingsListGroup label={t('mypage.sections.display')}>
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={ThemeDuoIcon} />}
              label={t('mypage.items.theme')}
              pathname="/settings/theme"
              value={<ThemeValue />}
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={FontSizeDuoIcon} />}
              label={t('mypage.items.fontSize')}
              pathname="/settings/font-size"
              value={<FontScaleValue />}
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={LanguageDuoIcon} />}
              label={t('settings:titles.language')}
              pathname="/settings/language"
              value={<LanguageValue />}
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={AppIconDuoIcon} />}
              label={t('mypage.items.appIcon')}
              pathname="/settings/app-icon"
              value={<AppIconValue />}
            />
          </SettingsListGroup>

          <SettingsListGroup label={t('mypage.sections.support')}>
            <SubscriptionMenuRow />
            <SettingsListGroup.Separator />
            <WhatsNewMenuRow />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={InquiryDuoIcon} />}
              label={t('mypage.items.inquiry')}
              pathname="/settings/inquiry"
            />
            <SettingsListGroup.Separator />
            <MyPageMenuRow
              icon={<SettingsListGroup.Icon Icon={TermsDuoIcon} />}
              label={t('mypage.items.terms')}
              pathname="/settings/terms"
            />
            <SettingsListGroup.Separator />
            <AppVersionMenuRow />
          </SettingsListGroup>
        </VStack>

        <Spacing size={32} />

        <QueryErrorBoundary fallback={AccountActionButtons.Error}>
          <Suspense fallback={<AccountActionButtons.Loading />}>
            <AccountActionButtons />
          </Suspense>
        </QueryErrorBoundary>

        <Spacing size={40} />
      </MyPagePaneLayout>
    </MyPageMenuNavigationProvider>
  );
}

const THEME_LABEL_KEYS = {
  system: 'theme.system',
  light: 'theme.light',
  dark: 'theme.dark',
} as const satisfies Record<ThemeMode, string>;

const FONT_SCALE_LABEL_KEYS = {
  xsmall: 'fontSize.xsmall',
  small: 'fontSize.small',
  medium: 'fontSize.medium',
  large: 'fontSize.large',
  xlarge: 'fontSize.xlarge',
} as const satisfies Record<FontScale, string>;

function ThemeValue() {
  const { t } = useTranslation('settings');
  const { mode } = useAppTheme();

  return <SettingsListGroup.Value>{t(THEME_LABEL_KEYS[mode])}</SettingsListGroup.Value>;
}

function FontScaleValue() {
  const { t } = useTranslation('settings');
  const { fontScale } = useFontScale();

  return <SettingsListGroup.Value>{t(FONT_SCALE_LABEL_KEYS[fontScale])}</SettingsListGroup.Value>;
}

function LanguageValue() {
  const { t } = useTranslation('settings');
  const { languageMode } = useLanguage();

  // 언어 이름은 언어 설정 화면처럼 그 언어로 고정해 적는다
  return (
    <SettingsListGroup.Value>
      {languageMode === 'system' ? t('language.system') : APP_LOCALES[languageMode].nativeName}
    </SettingsListGroup.Value>
  );
}
