import { VOICE_RECORDING_RETENTION_DAYS } from '@aido/api/vocabulary';
import { FlashList } from '@shopify/flash-list';
import {
  useVoiceNoteDraftRepository,
  useVoiceNoteStorageService,
} from '@src/bootstrap/providers/di-context';
import { useFormatQuotaStatus } from '@src/features/billing/subscription/hooks/use-format-quota-status';
import { useQuotaStatus } from '@src/features/billing/subscription/hooks/use-quota-status';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { SECONDS_PER_MINUTE } from '@src/shared/constants/time-units';
import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useNavigationTap } from '@src/shared/hooks/use-navigation-tap';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  AUTOMATIC_SCROLL_EDGES,
  Box,
  Button,
  ErrorIllustration,
  HStack,
  IconButton,
  MemoIllustration,
  MoreIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ReadableContent,
  Result,
  StyledSafeAreaView,
  Text,
  TextSkeleton,
  VStack,
  SettingsListGroup,
  SoundOffIcon,
  TrashIcon,
  useOpenSheet,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { formatCount, formatFileSize } from '@src/shared/utils/number-format';
import { range } from 'es-toolkit';
import { Link, useRouter } from 'expo-router';
import { PressableFeedback, Skeleton } from 'heroui-native';
import type { PropsWithChildren } from 'react';
import { ScrollView } from 'react-native';
import { match } from 'ts-pattern';

import { type VoiceNote, VoiceNotePolicy, type VoiceNoteStatus } from '../domains/voice-note.model';
import { useConfirmSoundRemoval } from '../hooks/use-confirm-sound-removal';
import { useDeleteVoiceNote } from '../hooks/use-delete-voice-note';
import { useRemoveVoiceNoteSound } from '../hooks/use-remove-voice-note-sound';
import { useStartVoiceNote } from '../hooks/use-start-voice-note';
import { useVoiceNotes } from '../hooks/use-voice-notes';
import { formatMediaTime } from '../utils/media-time.view-model';

const ROW_ICON_SIZE = 20;
const LOADING_ROW_COUNT = 3;

/** 기기에 남은 녹음과 소리가 차지하는 크기. 고양이로 여는 목록과 마이의 "녹음"이 함께 쓴다 */
export function VoiceNoteList() {
  const { t } = useTranslation('voiceNote');
  const drafts = useVoiceNoteDraftRepository();
  const storage = useVoiceNoteStorageService();
  const accountId = useSuspenseMyAccountId();
  const [notes] = useVoiceNotes(accountId);
  const { totalBytes, bytesByDraftId } = storage.getRecordingUsage(accountId, notes);

  if (notes.length === 0) {
    return drafts.isStorageOpen ? (
      <VoiceNoteListEmpty />
    ) : (
      // 저장소를 열지 못했을 뿐 녹음은 기기에 있다. 비었다고 말하지 않는다
      <Result
        icon={<ErrorIllustration />}
        title={t('list.loadFailed')}
        testID="voice-note-list-locked"
      />
    );
  }

  return (
    <FlashList
      data={notes}
      keyExtractor={(note) => note.draftId}
      // 아래 safe area는 iOS가 띄워 줄이 유리 탭 막대 밑으로 스크롤된다
      contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={
        <ReadableRow className="pt-4 pb-3">
          <StorageSummary totalBytes={totalBytes} />
        </ReadableRow>
      }
      renderItem={({ item, index }) => (
        <ReadableRow>
          <Box
            className={cn(
              'bg-surface',
              index === 0 && 'rounded-t-3xl pt-1',
              index === notes.length - 1 && 'rounded-b-3xl pb-1',
            )}
          >
            <VoiceNoteList.Item note={item} soundBytes={bytesByDraftId[item.draftId] ?? 0} />
          </Box>
        </ReadableRow>
      )}
      ListFooterComponent={
        <ReadableRow className="pt-3 pb-6">
          {totalBytes > 0 && <RemoveAllSoundsButton />}
        </ReadableRow>
      }
    />
  );
}

interface VoiceNoteListItemProps {
  note: VoiceNote;
  /** 기기에 남은 소리의 크기. 없으면 0 */
  soundBytes: number;
}

function VoiceNoteListItem({ note, soundBytes }: VoiceNoteListItemProps) {
  const { t } = useTranslation('voiceNote');
  const dateFormatContext = useDateFormatContext();
  const todayKey = useTodayKey();
  const deleteVoiceNote = useDeleteVoiceNote();
  const openMenu = useOpenVoiceNoteMenu();
  const removeSound = useRemoveVoiceNoteSound();
  const handleMenuPress = useSingleTap(() => openMenu(note));
  const fontScaledSize = useFontScaledSize();
  const menuIconSize = fontScaledSize(ROW_ICON_SIZE);
  const router = useRouter();
  const navigate = useNavigationTap(router.navigate);
  const href = {
    pathname: '/voice-notes/[draftId]',
    params: { draftId: note.draftId },
  } as const;
  const title = VoiceNotePolicy.findDigestTitle(note) ?? t('result.defaultTitle');
  const status = VoiceNotePolicy.getStatus(note);
  const hasSound = soundBytes > 0;
  const canRemoveSound = VoiceNotePolicy.canRemoveSound(note);

  return (
    <HStack align="center" className="pr-2">
      <Link
        href={href}
        asChild
        // 두 줄을 잇달아 눌러도 상세가 하나만 쌓이게 탭은 이동 가드를 거친다
        onPress={(event) => {
          event.preventDefault();
          navigate(href);
        }}
      >
        <Link.Trigger>
          <PressableFeedback
            accessibilityRole="button"
            // 스크린리더는 메뉴를 열지 않고 줄에서 바로 한다
            accessibilityActions={[
              ...(canRemoveSound ? [{ name: 'removeSound', label: t('list.removeSound') }] : []),
              { name: 'delete', label: t('result.delete') },
            ]}
            onAccessibilityAction={({ nativeEvent: { actionName } }) => {
              if (actionName === 'removeSound') {
                removeSound(note);
              } else if (actionName === 'delete') {
                deleteVoiceNote(note);
              }
            }}
            className="min-w-0 flex-1 py-3 pl-5"
            testID="voice-note-draft"
          >
            <HStack gap={12} align="center">
              <VStack flex={1} gap={2}>
                <Text size="b2" weight="medium" numberOfLines={1}>
                  {title}
                </Text>
                <HStack gap={6} wrap="wrap">
                  <StatusText status={status} />
                  <Text size="b4" color="muted" className="tabular-nums">
                    {t('result.meta', {
                      date: formatYearAwareDateLabel(note.createdAt, todayKey, dateFormatContext),
                      duration: formatMediaTime(note.durationMs),
                    })}
                  </Text>
                </HStack>
              </VStack>
              <Text size="b4" color="muted" className="tabular-nums">
                {hasSound
                  ? formatFileSize(soundBytes, dateFormatContext.locale)
                  : t('list.noSound')}
              </Text>
            </HStack>
          </PressableFeedback>
        </Link.Trigger>
        <Link.Preview />
        <Link.Menu>
          {canRemoveSound && (
            <Link.MenuAction icon="speaker.slash" onPress={() => removeSound(note)}>
              {t('list.removeSound')}
            </Link.MenuAction>
          )}
          <Link.MenuAction icon="trash" destructive onPress={() => deleteVoiceNote(note)}>
            {t('result.delete')}
          </Link.MenuAction>
        </Link.Menu>
      </Link>
      <IconButton
        accessibilityLabel={t('list.menu', { title })}
        onPress={handleMenuPress}
        testID="voice-note-menu"
        icon={<MoreIcon width={menuIconSize} height={menuIconSize} colorClassName="text-muted" />}
      />
    </HStack>
  );
}
VoiceNoteList.Item = VoiceNoteListItem;

/** 정리한 녹음은 제목이 말해 주어 적지 않는다. 사람이 할 일이 남은 두 상태만 색을 준다 */
function StatusText({ status }: { status: VoiceNoteStatus }) {
  const { t } = useTranslation('voiceNote');

  return match(status)
    .with('digested', () => null)
    .with('not-digested', 'digest-failed', (current) => (
      <Text size="b4" color="accent">
        {t(`list.status.${current}`)}
      </Text>
    ))
    .with('digesting', 'sound-only', (current) => (
      <Text size="b4" color="muted">
        {t(`list.status.${current}`)}
      </Text>
    ))
    .exhaustive();
}

function StorageSummary({ totalBytes }: { totalBytes: number }) {
  const { t } = useTranslation('voiceNote');
  const { locale } = useDateFormatContext();

  return (
    <VStack gap={16} className="rounded-3xl bg-surface px-5 py-5">
      <VStack gap={2}>
        <Text size="h1" weight="bold" className="tabular-nums" testID="voice-storage-total">
          {formatFileSize(totalBytes, locale)}
        </Text>
        <Text size="b4" color="muted">
          {t('list.retention', { count: VOICE_RECORDING_RETENTION_DAYS })}
        </Text>
      </VStack>
      <RecordLink variant="secondary" />
    </VStack>
  );
}

function VoiceNoteListEmpty() {
  const { t } = useTranslation('voiceNote');

  return (
    <Result
      icon={<MemoIllustration />}
      title={t('list.empty')}
      description={t('list.emptyDescription')}
      button={<RecordLink variant="primary" />}
      testID="voice-storage-empty"
    />
  );
}

function RecordLink({ variant }: { variant: 'primary' | 'secondary' }) {
  const { t } = useTranslation('voiceNote');
  const startVoiceNote = useStartVoiceNote();
  const router = useRouter();
  const start = useSingleTap(() =>
    startVoiceNote({
      entry: 'voice_note_list',
      onReadyToRecord: () =>
        router.push({ pathname: '/voice-notes/record', params: { entry: 'voice_note_list' } }),
    }),
  );

  return (
    <VStack gap={8}>
      <Button
        size="md"
        variant={variant}
        className="min-w-32"
        onPress={start}
        testID="voice-note-list-record"
      >
        {t('list.record')}
      </Button>
      <RecordAllowance />
    </VStack>
  );
}

/** 무료가 누르기 전에 아는 이번 달 남은 횟수와 한 번의 길이. 제한이 없으면 적지 않는다 */
function RecordAllowance() {
  const { t } = useTranslation('voiceNote');
  const { locale } = useDateFormatContext();
  const { status, isPending, maxSeconds } = useQuotaStatus('VOICE_NOTE');
  const formatQuotaStatus = useFormatQuotaStatus();
  const label = formatQuotaStatus(status);

  if (isPending) {
    return <TextSkeleton size="e1" className="w-40 self-center" />;
  }
  return (
    label != null && (
      <Text size="e1" color="muted" align="center" testID="voice-note-allowance">
        {status.type === 'remaining' && maxSeconds != null
          ? t('list.allowance', {
              amount: formatCount(status.count, locale),
              minutes: Math.round(maxSeconds / SECONDS_PER_MINUTE),
            })
          : label}
      </Text>
    )
  );
}

function RemoveAllSoundsButton() {
  const { t } = useTranslation('voiceNote');
  const { trackEvent } = useTrack();
  const storage = useVoiceNoteStorageService();
  const accountId = useSuspenseMyAccountId();
  const confirmRemoval = useConfirmSoundRemoval();
  // 확인 창이 뜨기 전에 한 번 더 눌러도 창이 두 번 열리지 않게 한다
  const removeAll = useSingleTap(async () => {
    if (await confirmRemoval(t('list.removeAllSoundsTitle'))) {
      storage.removeAllRecordings(accountId);
      trackEvent('settings_changed', { setting: 'voice_storage', value: 'remove_all' });
    }
  });

  return (
    <Button variant="tertiary" onPress={removeAll} testID="voice-storage-remove-all">
      {t('list.removeAllSounds')}
    </Button>
  );
}

/** 가상 목록은 머리·줄·꼬리를 따로 그려 저마다 옆 여백과 읽기 너비를 준다 */
function ReadableRow({ className, children }: PropsWithChildren<{ className?: string }>) {
  return (
    <StyledSafeAreaView edges={AUTOMATIC_SCROLL_EDGES}>
      <ReadableContent className={cn('px-4', className)}>{children}</ReadableContent>
    </StyledSafeAreaView>
  );
}

function VoiceNoteListLoading() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" scrollEnabled={false}>
      <ReadableRow className="pt-4 pb-3">
        <VStack gap={16} className="rounded-3xl bg-surface px-5 py-5">
          <VStack gap={2}>
            <TextSkeleton size="h1" className="w-32" />
            <TextSkeleton size="b4" className="w-2/3" />
          </VStack>
          <VStack gap={8}>
            <Skeleton className="h-11 rounded-field" />
            <RecordAllowance />
          </VStack>
        </VStack>
      </ReadableRow>
      <ReadableRow>
        <Box className="rounded-3xl bg-surface py-1">
          {range(LOADING_ROW_COUNT).map((index) => (
            <HStack key={index} gap={12} align="center" className="py-3 pr-13 pl-5">
              <VStack flex={1} gap={2}>
                <TextSkeleton size="b2" className="w-1/2" />
                <TextSkeleton size="b4" className="w-1/3" />
              </VStack>
              <TextSkeleton size="b4" className="w-12" />
            </HStack>
          ))}
        </Box>
      </ReadableRow>
    </ScrollView>
  );
}
VoiceNoteList.Loading = VoiceNoteListLoading;

function VoiceNoteListError({ reset }: QueryErrorFallbackProps) {
  const { t } = useTranslation('voiceNote');

  return <QueryErrorFallback title={t('list.loadFailed')} reset={reset} />;
}
VoiceNoteList.Error = VoiceNoteListError;

/** 녹음 한 줄에서 지울 것을 시트로 고른다. 고르면 시트를 내리고 확인을 받는다 */
function useOpenVoiceNoteMenu(): (note: VoiceNote) => Promise<void> {
  const openSheet = useOpenSheet();
  const removeSound = useRemoveVoiceNoteSound();
  const deleteVoiceNote = useDeleteVoiceNote();

  return async (note) => {
    const choice = await openSheet<'remove-sound' | 'delete'>((close) => (
      <VoiceNoteMenu
        note={note}
        onRemoveSound={() => close('remove-sound')}
        onDelete={() => close('delete')}
      />
    ));

    if (choice === 'remove-sound') {
      await removeSound(note);
    }
    if (choice === 'delete') {
      await deleteVoiceNote(note);
    }
  };
}

interface VoiceNoteMenuProps {
  note: VoiceNote;
  onRemoveSound: () => void;
  onDelete: () => void;
}

function VoiceNoteMenu({ note, onRemoveSound, onDelete }: VoiceNoteMenuProps) {
  const { t } = useTranslation('voiceNote');

  return (
    <VStack gap={12}>
      <Text size="b1" weight="bold" numberOfLines={1} accessibilityRole="header">
        {VoiceNotePolicy.findDigestTitle(note) ?? t('result.defaultTitle')}
      </Text>
      <SettingsListGroup className="-mx-4 bg-transparent py-0">
        {VoiceNotePolicy.canRemoveSound(note) && (
          <SettingsListGroup.Item
            icon={<SettingsListGroup.Icon Icon={SoundOffIcon} />}
            label={t('list.removeSound')}
            hasArrow={false}
            onPress={onRemoveSound}
            testID="voice-storage-remove"
          />
        )}
        <SettingsListGroup.Item
          icon={<SettingsListGroup.Icon Icon={TrashIcon} tone="danger" />}
          label={t('result.delete')}
          tone="danger"
          hasArrow={false}
          onPress={onDelete}
          testID="voice-note-delete"
        />
      </SettingsListGroup>
    </VStack>
  );
}
