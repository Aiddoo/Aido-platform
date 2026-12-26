import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import '@src/shared/i18n/init';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import {
  createLocalFileSystemFake,
  createTestDi,
  createTestQueryClient,
  createVoiceNoteStorageFake,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import VoiceStorageScreen from '../../../../app/(app)/(tabs)/(me,todos)/settings/voice-storage';
import { createVoiceNoteDigest, createSpokenVoiceNote } from './voice-note.fixtures';

const ACCOUNT_ID = 'user-1';
const OWNER_DIRECTORY = ['voice-notes', ACCOUNT_ID];

async function renderVoiceStorage({
  hasRecording = true,
  hasOrphanFile = false,
}: { hasRecording?: boolean; hasOrphanFile?: boolean } = {}) {
  const files = createLocalFileSystemFake();
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));
  const di = createTestDi({
    ports: { queryClient, ...createVoiceNoteStorageFake(files).ports },
  });
  if (hasRecording) {
    files.addFile(OWNER_DIRECTORY, 'draft-1-0.wav', { sizeBytes: 2_500_000 });
    di.voiceNoteDraftRepository.save(
      ACCOUNT_ID,
      createSpokenVoiceNote({
        digest: createVoiceNoteDigest({ title: '주간 회의' }),
        recordings: [{ fileName: 'draft-1-0.wav', startMs: 0 }],
      }),
    );
  }
  if (hasOrphanFile) {
    files.addFile(OWNER_DIRECTORY, 'failed-0.wav', { sizeBytes: 4_096 });
  }

  await renderScreen(<VoiceStorageScreen />, { di, withLocalDate: true, withOverlay: true });

  return { di, files };
}

/** 줄의 메뉴와 같은 일을 하는 스크린 리더 동작으로 연다 */
async function askToRemoveSound() {
  fireEvent(await screen.findByTestId('voice-note-draft'), 'accessibilityAction', {
    nativeEvent: { actionName: 'removeSound' },
  }).catch(jest.fn());
}

describe('VoiceStorageScreen', () => {
  describe('녹음 저장 공간', () => {
    it('확인을 누르면 소리만 삭제하고 들은 내용과 요약은 남는다', async () => {
      // Given
      const { di, files } = await renderVoiceStorage();
      await askToRemoveSound();

      // When
      await fireEvent.press(await screen.findByText('삭제'));

      // Then
      await waitFor(() =>
        expect(screen.getByTestId('voice-storage-total')).toHaveTextContent('0 KB'),
      );
      const note = di.voiceNoteDraftRepository.find(ACCOUNT_ID, 'draft-1');
      expect(note?.recordings).toEqual([]);
      expect(note?.digest?.title).toBe('주간 회의');
      expect(note?.sentences).toHaveLength(1);
      expect(files.hasFile(OWNER_DIRECTORY, 'draft-1-0.wav')).toBe(false);
    });

    it('확인 창에서 취소하면 아무것도 지우지 않는다', async () => {
      // Given
      const { files } = await renderVoiceStorage();
      await askToRemoveSound();

      // When
      await fireEvent.press(await screen.findByText('취소'));

      // Then
      expect(files.hasFile(OWNER_DIRECTORY, 'draft-1-0.wav')).toBe(true);
      expect(screen.getByTestId('voice-storage-total')).toHaveTextContent('2.5 MB');
    });

    it('소리 모두 삭제를 확인하면 어느 녹음에도 속하지 않은 파일까지 지우고 녹음은 남긴다', async () => {
      // Given
      const { di, files } = await renderVoiceStorage({ hasOrphanFile: true });
      fireEvent.press(await screen.findByTestId('voice-storage-remove-all')).catch(jest.fn());

      // When
      await fireEvent.press(await screen.findByText('삭제'));

      // Then
      await waitFor(() => expect(files.listFiles(OWNER_DIRECTORY)).toEqual([]));
      expect(di.voiceNoteDraftRepository.findAll(ACCOUNT_ID)).toHaveLength(1);
    });
  });
});
