import '@src/shared/i18n/init';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { createTestDi, createTestQueryClient, createVoiceNoteStorageFake } from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';
import type { ComponentProps } from 'react';
import { State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';

import { createSpokenVoiceNote } from '../../__tests__/voice-note.fixtures';
import type { VoiceNotePlayback } from '../../domains/voice-note-playback.model';
import type { VoiceNotePlayer } from '../../hooks/use-voice-note-player';
import { VoiceNotePlayerBar } from './voice-note-player-bar';

const ACCOUNT_ID = 'user-1';
const DRAFT_ID = 'draft-1';

function createPlayerStub(initial: Partial<VoiceNotePlayback> = {}) {
  const listeners = new Set<() => void>();
  let playback: VoiceNotePlayback = {
    isLoaded: true,
    isPlaying: false,
    positionMs: 0,
    durationMs: 120_000,
    ...initial,
  };
  const player: jest.Mocked<VoiceNotePlayer> = {
    subscribe: jest.fn((listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
    getPlayback: jest.fn(() => playback),
    togglePlay: jest.fn(() => Promise.resolve()),
    seekTo: jest.fn((_positionMs: number) => Promise.resolve()),
    playFrom: jest.fn((_positionMs: number) => Promise.resolve()),
  };
  const emit = (next: Partial<VoiceNotePlayback>) => {
    playback = { ...playback, ...next };
    for (const listener of listeners) {
      listener();
    }
  };
  return { player, emit, getListenerCount: () => listeners.size };
}

/** 막대는 지금 화면의 녹음을 스스로 읽는다. 내 정보와 녹음, 주소의 id를 먼저 둔다 */
function renderCurrentNoteBar(props: ComponentProps<typeof VoiceNotePlayerBar>) {
  jest.mocked(useLocalSearchParams).mockReturnValue({ draftId: DRAFT_ID });
  const queryClient = createTestQueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id: ACCOUNT_ID }));
  const di = createTestDi({ ports: { queryClient, ...createVoiceNoteStorageFake().ports } });
  di.voiceNoteDraftRepository.save(ACCOUNT_ID, createSpokenVoiceNote({ draftId: DRAFT_ID }));

  return renderScreen(<VoiceNotePlayerBar {...props} />, { di });
}

async function renderBar(player: VoiceNotePlayer) {
  const view = await renderCurrentNoteBar({ player, sound: 'playable' });
  // 칸 계산은 화면 폭을 받은 뒤에 한다
  await fireEvent.layout(screen.getByLabelText('재생 위치'), { width: 200, height: 32 });
  return view;
}

describe('VoiceNotePlayerBar', () => {
  it('드래그를 끝낸 위치로 옮긴다', async () => {
    // Given
    const { player } = createPlayerStub();
    await renderBar(player);

    // When
    await act(async () => {
      fireGestureHandler(getByGestureTestId('voice-note-scrubber'), [
        { state: State.BEGAN, x: 50 },
        { state: State.ACTIVE, x: 80 },
        { state: State.END, x: 100 },
      ]);
    });

    // Then
    expect(player.seekTo).toHaveBeenCalledTimes(1);
    expect(player.seekTo).toHaveBeenCalledWith(60_000);
  });

  it('다른 제스처에 가로채여 끊긴 드래그는 위치를 옮기지 않는다', async () => {
    // Given
    const { player } = createPlayerStub();
    await renderBar(player);

    // When
    await act(async () => {
      fireGestureHandler(getByGestureTestId('voice-note-scrubber'), [
        { state: State.BEGAN, x: 50 },
        { state: State.ACTIVE, x: 80 },
        { state: State.CANCELLED, x: 100 },
      ]);
    });

    // Then
    expect(player.seekTo).not.toHaveBeenCalled();
  });

  it('화면 밖까지 끌어도 노트 범위 안으로 옮긴다', async () => {
    // Given
    const { player } = createPlayerStub();
    await renderBar(player);

    // When
    await act(async () => {
      fireGestureHandler(getByGestureTestId('voice-note-scrubber'), [
        { state: State.BEGAN, x: 50 },
        { state: State.END, x: 900 },
      ]);
    });

    // Then
    expect(player.seekTo).toHaveBeenCalledWith(120_000);
  });

  it('화면이 사라지면 재생 위치 구독을 푼다', async () => {
    // Given
    const { player, getListenerCount } = createPlayerStub();
    const { unmount } = await renderBar(player);

    // When
    await act(async () => unmount());

    // Then
    expect(getListenerCount()).toBe(0);
  });

  it.each([
    { sound: 'missing', reason: '녹음 파일이 없어서 다시 들을 수 없어요' },
    { sound: 'expired', reason: '30일이 지나 소리는 삭제됐어요' },
  ] as const)('소리가 없으면($sound) 재생 대신 까닭을 보여 준다', async ({ sound, reason }) => {
    // Given
    const { player } = createPlayerStub();

    // When
    await renderCurrentNoteBar({ player, sound });

    // Then
    expect(screen.getByText(reason)).toBeOnTheScreen();
    expect(screen.queryByLabelText('재생 위치')).toBeNull();
  });
});
