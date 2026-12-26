import { VOICE_RECORDING_RETENTION_DAYS } from '@aido/api/vocabulary';
import { FlashList } from '@shopify/flash-list';
import {
  useVoiceNoteDraftRepository,
  useVoiceNoteStorageService,
} from '@src/bootstrap/providers/di-context';
import { useSuspenseMyAccountId } from '@src/features/identity/user/hooks/use-suspense-my-account-id';
import { useTrack } from '@src/shared/analytics';
import { formatYearAwareDateLabel } from '@src/shared/date/format/date-format';
import { useDateFormatContext } from '@src/shared/hooks/use-date-format-context';
import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTodayKey } from '@src/shared/hooks/use-today-key';
import { useTranslation } from '@src/shared/i18n';
import {
  AUTOMATIC_SCROLL_EDGES,
  Box,
  Button,
  HStack,
  MenuContent,
  MoreIcon,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  ReadableContent,
  Result,
  StyledSafeAreaView,
  Text,
  TextSkeleton,
  TrashIcon,
  useConfirmBottomSheet,
  VStack,
} from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { formatFileSize } from '@src/shared/utils/number-format';
import { range } from 'es-toolkit';
import { Link, useRouter } from 'expo-router';
import { Menu, PressableFeedback } from 'heroui-native';
import { type ComponentProps, type PropsWithChildren, useState } from 'react';
import { ScrollView } from 'react-native';
import { match } from 'ts-pattern';

import { type VoiceNote, VoiceNotePolicy, type VoiceNoteStatus } from '../domains/voice-note.model';
import { useDeleteVoiceNote } from '../hooks/use-delete-voice-note';
import { useStartVoiceNote } from '../hooks/use-start-voice-note';
import { useVoiceNotes } from '../hooks/use-voice-notes';
import { formatMediaTime } from '../utils/media-time.view-model';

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
      <Result title={t('list.loadFailed')} testID="voice-note-list-locked" />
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
  const removeSound = useRemoveSound(note);
  const title = VoiceNotePolicy.findDigestTitle(note) ?? t('result.defaultTitle');
  const status = VoiceNotePolicy.getStatus(note);
  const hasSound = soundBytes > 0;
  // 소리만 있는 녹음에서 소리를 지우면 남는 것이 없어 녹음 삭제만 둔다
  const canRemoveSound = hasSound && VoiceNotePolicy.hasText(note);

  return (
    <HStack align="center" className="pr-2">
      <Link
        href={{ pathname: '/voice-notes/[draftId]', params: { draftId: note.draftId } }}
        asChild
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
                removeSound();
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
            <Link.MenuAction icon="speaker.slash" onPress={removeSound}>
              {t('list.removeSound')}
            </Link.MenuAction>
          )}
          <Link.MenuAction icon="trash" destructive onPress={() => deleteVoiceNote(note)}>
            {t('result.delete')}
          </Link.MenuAction>
        </Link.Menu>
      </Link>
      <MoreMenu label={t('list.menu', { title })}>
        {canRemoveSound && (
          <MoreMenu.Item
            title={t('list.removeSound')}
            onPress={removeSound}
            testID="voice-storage-remove"
          />
        )}
        <MoreMenu.Item
          title={t('result.delete')}
          variant="danger"
          onPress={() => deleteVoiceNote(note)}
          testID="voice-note-delete"
        />
      </MoreMenu>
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

function MoreMenu({ label, children }: PropsWithChildren<{ label: string }>) {
  const fontScaledSize = useFontScaledSize();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Menu isOpen={isOpen} onOpenChange={setIsOpen}>
      <Menu.Trigger asChild>
        <PressableFeedback
          accessibilityRole="button"
          accessibilityLabel={label}
          className="size-11 items-center justify-center rounded-full"
          testID="voice-note-menu"
        >
          <MoreIcon
            width={fontScaledSize(18)}
            height={fontScaledSize(18)}
            colorClassName="text-muted"
          />
        </PressableFeedback>
      </Menu.Trigger>
      <MenuContent width={200}>{children}</MenuContent>
    </Menu>
  );
}

interface MoreMenuItemProps extends Omit<ComponentProps<typeof Menu.Item>, 'children'> {
  title: string;
}

/** 이 메뉴의 두 줄은 모두 지우는 일이라 그림이 같다. 위험한 줄만 빨갛다 */
function MoreMenuItem({ title, variant, ...props }: MoreMenuItemProps) {
  const fontScaledSize = useFontScaledSize();

  return (
    <Menu.Item variant={variant} {...props}>
      <TrashIcon
        width={fontScaledSize(18)}
        height={fontScaledSize(18)}
        colorClassName={cn(variant === 'danger' ? 'text-danger-soft-foreground' : 'text-accent')}
      />
      <Menu.ItemTitle lineBreakStrategyIOS="hangul-word">{title}</Menu.ItemTitle>
    </Menu.Item>
  );
}
MoreMenu.Item = MoreMenuItem;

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
      title={t('list.empty')}
      description={t('list.retention', { count: VOICE_RECORDING_RETENTION_DAYS })}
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
    <Button variant={variant} onPress={start} testID="voice-note-list-record">
      {t('list.record')}
    </Button>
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

/** 글자와 요약은 남기고 소리만 지운다 */
function useRemoveSound({ draftId }: Pick<VoiceNote, 'draftId'>): () => Promise<void> {
  const { t } = useTranslation('voiceNote');
  const { trackEvent } = useTrack();
  const storage = useVoiceNoteStorageService();
  const accountId = useSuspenseMyAccountId();
  const confirmRemoval = useConfirmSoundRemoval();

  return async () => {
    if (await confirmRemoval(t('list.removeSoundTitle'))) {
      storage.removeRecordings(accountId, draftId);
      trackEvent('settings_changed', { setting: 'voice_storage', value: 'remove_one' });
    }
  };
}

function useConfirmSoundRemoval(): (title: string) => Promise<boolean> {
  const { t } = useTranslation(['voiceNote', 'common']);
  const confirmBottomSheet = useConfirmBottomSheet();

  return (title) =>
    confirmBottomSheet.openAsync({
      title,
      description: t('list.removeSoundDescription'),
      confirmLabel: t('common:actions.delete'),
      confirmVariant: 'danger',
      cancelLabel: t('common:actions.cancel'),
    });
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
        <VStack gap={2} className="rounded-3xl bg-surface px-5 py-5">
          <TextSkeleton size="h1" className="w-32" />
          <TextSkeleton size="b4" className="w-2/3" />
        </VStack>
      </ReadableRow>
      <ReadableRow>
        <Box className="rounded-3xl bg-surface py-1">
          {range(LOADING_ROW_COUNT).map((index) => (
            <VStack key={index} gap={2} className="px-5 py-3">
              <TextSkeleton size="b2" className="w-1/2" />
              <TextSkeleton size="b4" className="w-1/3" />
            </VStack>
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
