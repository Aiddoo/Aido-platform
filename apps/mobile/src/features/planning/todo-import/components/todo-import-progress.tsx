import { useTodoImportUploadSession } from '@src/bootstrap/providers/di-context';
import { useMyAccountId } from '@src/features/identity/user/hooks/use-my-account-id';
import { useIsOnline } from '@src/shared/hooks/use-is-online';
import { useOpenAppSettings } from '@src/shared/hooks/use-open-app-settings';
import { useTranslation } from '@src/shared/i18n';
import { useStoredValue } from '@src/shared/storage/use-stored-value';
import {
  Button,
  H4,
  HStack,
  InlineAlert,
  Mascot,
  Meter,
  Text,
  TextButton,
  useConfirmBottomSheet,
  VStack,
} from '@src/shared/ui';
import { useMutation, useSuspenseQuery } from '@tanstack/react-query';
import { Spinner, Surface } from 'heroui-native';
import { useSyncExternalStore } from 'react';

import { TodoImportPolicy } from '../domains/todo-import.model';
import { useTodoImportId } from '../hooks/use-todo-import-params';
import { useCancelTodoImportMutationOptions } from '../queries/todo-import.mutations';
import { useGetTodoImportQueryOptions } from '../queries/todo-import.queries';
import { todoImportSessionStoredValue } from '../schemas/todo-import-session-storage.schema';
import { getProgressView, type ProgressStage } from '../utils/todo-import-progress.view-model';
import { TodoImportFailureAlert } from './todo-import-failure-alert';

// 막대의 접근성 값이 백분율로 읽히게 0~100으로 그린다
const METER_MAX_PERCENT = 100;

const STAGE_LABEL_KEYS = {
  reading: 'progress.reading',
  uploading: 'progress.uploading',
  queued: 'progress.queued',
  creating: 'progress.creating',
} as const satisfies Record<ProgressStage, string>;

/** 앱을 나가도 서버가 마저 만들고, 연결이 끊기면 멈췄다 이어 간다 */
export function TodoImportProgress() {
  const { t } = useTranslation(['todoImport', 'common']);
  const [importId] = useTodoImportId();
  const uploadSession = useTodoImportUploadSession();
  const accountId = useMyAccountId();
  const confirmBottomSheet = useConfirmBottomSheet();
  const { data: todoImport } = useSuspenseQuery(useGetTodoImportQueryOptions({ importId }));
  const snapshot = useSyncExternalStore(uploadSession.subscribe, uploadSession.getSnapshot);
  const [storedSession] = useStoredValue(todoImportSessionStoredValue, accountId);
  const isOnline = useIsOnline();
  const cancelImport = useMutation(useCancelTodoImportMutationOptions({ importId, accountId }));
  const appSettings = useOpenAppSettings();

  const view = getProgressView(todoImport, snapshot, {
    hasStoredSession: storedSession?.importId === todoImport.id,
    isOnline,
  });

  const title = view.stage == null ? t('progress.stopped') : t(STAGE_LABEL_KEYS[view.stage]);
  const totalItemCount = TodoImportPolicy.calculateTotalItemCount(todoImport);

  const handleResumePress = () => {
    if (accountId != null) {
      uploadSession.resume({ accountId, untitledTitle: t('untitledEvent') });
    }
  };

  const handleCancelPress = () =>
    confirmBottomSheet.openAsync({
      title: t('progress.cancelConfirmTitle'),
      description: t('progress.cancelConfirmDescription'),
      confirmLabel: t('progress.cancel'),
      confirmVariant: 'danger',
      cancelLabel: t('progress.keepGoing'),
      onConfirm: () => cancelImport.mutateAsync(),
    });

  return (
    <VStack gap={16}>
      <Mascot pose="seated" className="h-28 self-center" />
      <Surface className="gap-4 p-5">
        <VStack gap={4} align="center">
          {/* 하는 일이 바뀔 때마다 한 번 읽는다 */}
          <HStack
            align="center"
            justify="center"
            gap={8}
            accessible
            accessibilityLabel={
              view.stage == null ? title : `${title}, ${t('progress.stageStatus.active')}`
            }
            accessibilityLiveRegion="polite"
          >
            {view.stage != null && <Spinner size="sm" />}
            <H4 align="center" className="shrink">
              {title}
            </H4>
          </HStack>
          {view.stage != null && (
            <Text size="b3" color="muted" align="center">
              {t('progress.leaveNotice')}
            </Text>
          )}
        </VStack>
        <VStack gap={8}>
          <Meter
            value={Math.round(view.ratio * METER_MAX_PERCENT)}
            maximum={METER_MAX_PERCENT}
            size="md"
          />
          <Text size="b3" weight="semibold" align="center" className="tabular-nums">
            {view.stage === 'creating'
              ? t('progress.processedCount', {
                  total: totalItemCount,
                  count: todoImport.processedItemCount,
                })
              : t('progress.totalCount', { count: totalItemCount })}
          </Text>
        </VStack>
      </Surface>

      <TodoImportFailureAlert />
      {!isOnline && <InlineAlert status="danger" title={t('progress.offline')} />}
      {view.pauseReason === 'interrupted' && (
        <InlineAlert
          status="danger"
          title={t('progress.paused')}
          action={
            <Button size="sm" variant="secondary" onPress={handleResumePress}>
              {t('progress.resume')}
            </Button>
          }
        />
      )}
      {/* 권한이 꺼진 채 다시 시도하면 같은 자리에서 멈추므로 설정으로 보낸다. 켜고 돌아오면 앱이 이어 간다 */}
      {view.pauseReason === 'permission' && (
        <InlineAlert
          status="danger"
          title={t('progress.pausedPermission')}
          // 설정 화면이 없는 기기(Mac)는 글로 가는 길만 보인다
          description={appSettings.canOpen ? undefined : t('permission.deniedDescriptionMac')}
          action={
            appSettings.canOpen ? (
              <Button size="sm" variant="secondary" onPress={appSettings.open}>
                {t('permission.openSettings')}
              </Button>
            ) : undefined
          }
        />
      )}
      {view.isSentElsewhere && (
        <InlineAlert status="default" title={t('progress.notOnThisDevice')} />
      )}
      {view.canStop && (
        <TextButton
          className="self-center"
          isDisabled={cancelImport.isPending}
          onPress={handleCancelPress}
        >
          {t('progress.cancel')}
        </TextButton>
      )}
    </VStack>
  );
}
