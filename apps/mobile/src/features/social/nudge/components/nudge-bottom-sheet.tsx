import { NUDGE_LIMITS } from '@aido/api/vocabulary';
import aidoBannerImage from '@assets/images/aido_banner.webp';
import { zodResolver } from '@hookform/resolvers/zod';
import { useHaptics } from '@src/bootstrap/providers/di-context';
import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { useQuotaStatus } from '@src/features/billing/subscription/hooks/use-quota-status';
import { useRouteParams } from '@src/shared/hooks/use-route-params';
import { useSingleTap } from '@src/shared/hooks/use-single-tap';
import { useTranslation } from '@src/shared/i18n';
import {
  TextArea,
  BottomSheet,
  Button,
  KeyboardBottomSheet,
  Text,
  VStack,
  Box,
  useSheetRoute,
  Image,
} from '@src/shared/ui';
import { useMutation } from '@tanstack/react-query';
import { noop } from 'es-toolkit';
import type { ComponentProps } from 'react';
import { Controller, FormState, useForm } from 'react-hook-form';

import {
  useSendRemindNudgeMutationOptions,
  useSendTodoNudgeMutationOptions,
} from '../queries/todo-nudge.mutations';
import { nudgeFormSchema } from '../schemas/nudge-form.schema';
import { remindNudgeParamsSchema } from '../schemas/nudge-params.schema';

export interface NudgeReceiver {
  id: string;
  displayName: string;
}

export interface NudgeTargetTodo {
  id: number;
  title: string;
}

interface SheetProps extends Omit<ComponentProps<typeof KeyboardBottomSheet>, 'children'> {
  /** 보낸 뒤. 부른 쪽이 `close()`로 시트를 내린다 */
  onSent: () => void;
}

interface NudgeBottomSheetProps extends SheetProps {
  receiver: NudgeReceiver;
  todo: NudgeTargetTodo;
}

export function NudgeBottomSheet({ receiver, todo, ...sheetProps }: NudgeBottomSheetProps) {
  const { t } = useTranslation('todo');
  const haptics = useHaptics();
  const gate = useEntitlementGate('NUDGE', { surface: 'todo_nudge' });
  const { status: quota } = useQuotaStatus('NUDGE');
  const sendNudge = useMutation(useSendTodoNudgeMutationOptions());

  return (
    <NudgeMessageBottomSheet
      {...sheetProps}
      receiver={receiver}
      caption={t('nudge.whenTodo', { title: todo.title })}
      placeholder={t('nudge.placeholder')}
      notice={quota.type === 'remaining' ? t('nudge.remaining', { count: quota.count }) : undefined}
      onSend={(message) =>
        sendNudge.mutateAsync({ receiverId: receiver.id, todoId: todo.id, message })
      }
      onSendFailed={(error) => {
        // 한도에 막힌 실패는 전역 토스트 대신 한도 안내를 띄운다. 그 밖의 안내는 mutation의 meta.errorFeedback이 한다
        if (gate.promptIfBlockedError(error)) {
          haptics.notify('error');
        }
      }}
    />
  );
}

interface RemindNudgeBottomSheetProps extends SheetProps {
  receiver: NudgeReceiver;
}

export function RemindNudgeBottomSheet({ receiver, ...sheetProps }: RemindNudgeBottomSheetProps) {
  const { t } = useTranslation('todo');
  const sendRemindNudge = useMutation(useSendRemindNudgeMutationOptions());

  return (
    <NudgeMessageBottomSheet
      {...sheetProps}
      receiver={receiver}
      caption={t('nudge.remindTitle')}
      placeholder={t('nudge.remindPlaceholder')}
      onSend={(message) => sendRemindNudge.mutateAsync({ receiverId: receiver.id, message })}
      // 쿨다운 거절을 포함한 실패 안내는 mutation의 meta.errorFeedback이 한 번 한다
      onSendFailed={noop}
    />
  );
}

function RemindNudgeBottomSheetRoute() {
  const [{ userId, name }] = useRouteParams(remindNudgeParamsSchema);
  const sheet = useSheetRoute('/feed');

  return (
    <RemindNudgeBottomSheet
      receiver={{ id: userId, displayName: name }}
      isOpen={sheet.isOpen}
      onOpenChange={sheet.onOpenChange}
      onSent={() => sheet.close()}
    />
  );
}
RemindNudgeBottomSheet.Route = RemindNudgeBottomSheetRoute;

interface NudgeMessageBottomSheetProps extends SheetProps {
  receiver: NudgeReceiver;
  caption: string;
  placeholder: string;
  /** 보내기 버튼 바로 위의 한 줄. 독촉 콕은 횟수를 쓰지 않아 없다 */
  notice?: string;
  onSend: (message: string | undefined) => Promise<unknown>;
  /** 보내지 못했을 때. 시트와 적은 글은 그대로 남는다 */
  onSendFailed: (error: unknown) => void;
}

function NudgeMessageBottomSheet({
  receiver,
  caption,
  placeholder,
  notice,
  onSend,
  onSendFailed,
  onSent,
  ...sheetProps
}: NudgeMessageBottomSheetProps) {
  const { t } = useTranslation('todo');
  const form = useForm({
    resolver: zodResolver(nudgeFormSchema),
    defaultValues: { message: '' },
    mode: 'onChange',
  });

  // 시트는 닫히면 인스턴스가 사라져 적은 글을 따로 비우지 않는다
  const submitNudge = form.handleSubmit(async ({ message }) => {
    await onSend(message);
    onSent();
  });
  // isSubmitting은 다음 렌더에야 켜져 같은 프레임의 두 번째 탭이 콕을 한 번 더 보낸다
  const handleSavePress = useSingleTap(() => {
    submitNudge().catch(onSendFailed);
  });

  return (
    <KeyboardBottomSheet
      {...sheetProps}
      footer={
        <FormState
          control={form.control}
          render={({ isSubmitting, isSubmitSuccessful, isValid }) => (
            <VStack gap={8}>
              {notice != null && (
                <Text size="b4" color="muted" align="center">
                  {notice}
                </Text>
              )}
              <Button
                onPress={handleSavePress}
                testID="nudge-send"
                isDisabled={!isValid}
                // 보내면 시트가 내려가는 동안에도 적은 글이 남는다. 그동안 다시 보내지 않는다
                isLoading={isSubmitting || isSubmitSuccessful}
              >
                {t('nudge.send')}
              </Button>
            </VStack>
          )}
        />
      }
    >
      <VStack gap={16}>
        {/* 오른쪽 고양이가 긴 제목을 가리지 않게 그 폭만큼 비우고, 글은 가운데가 아니라 왼쪽에 맞춘다 */}
        <VStack gap={4} className="pr-22">
          <BottomSheet.Title className="text-left">{t('nudge.sheetTitle')}</BottomSheet.Title>
          <BottomSheet.Description align="start">{caption}</BottomSheet.Description>
        </VStack>

        <Box>
          <Image
            source={aidoBannerImage}
            className="absolute right-4 size-18 -translate-y-11"
            contentFit="contain"
          />
          <Controller
            control={form.control}
            name="message"
            render={({ field, fieldState }) => (
              <TextArea
                ref={field.ref}
                label={t('nudge.to', { name: receiver.displayName })}
                isInvalid={fieldState.error != null}
                placeholder={placeholder}
                value={field.value ?? ''}
                onChange={field.onChange}
                className="z-10 max-h-32 min-h-20"
                errorMessage={
                  fieldState.error == null
                    ? undefined
                    : t('form.nudgeMessageMax', { count: NUDGE_LIMITS.MAX_MESSAGE_LENGTH })
                }
              />
            )}
          />
        </Box>
      </VStack>
    </KeyboardBottomSheet>
  );
}
