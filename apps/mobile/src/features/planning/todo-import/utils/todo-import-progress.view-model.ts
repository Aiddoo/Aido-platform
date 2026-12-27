import { match, P } from 'ts-pattern';

import {
  type TodoImport,
  type TodoImportDeviceUpload,
  TodoImportPolicy,
} from '../domains/todo-import.model';
import type {
  TodoImportPauseReason,
  TodoImportUploadSnapshot,
} from '../services/todo-import-upload.session';

/** queued는 서버가 다 받고 만들 차례를 기다린다 */
export type ProgressStage = 'reading' | 'uploading' | 'queued' | 'creating';

/** 막대 하나를 옮기기와 만들기가 이어서 채운다. 단계마다 처음부터 채우면 넘어갈 때 막대가 비었다 다시 찬다 */
const UPLOAD_SHARE = 0.5;

interface ProgressView {
  /** 지금 하는 일. 멈췄거나 끝났으면 null */
  stage: ProgressStage | null;
  /** 옮기기부터 만들기까지 전체에서 지난 만큼(0~1) */
  ratio: number;
  /** 이 기기의 업로드가 멈춘 이유. 멈추지 않았거나 업로드 중·온라인이 아니면 null */
  pauseReason: TodoImportPauseReason | null;
  /** 업로드 중인데 이 기기가 보내고 있지도, 이어 보낼 상태를 갖고 있지도 않다(다른 기기에서 시작했다) */
  isSentElsewhere: boolean;
  /** 이 기기가 더 보내지 않는 업로드라 사용자가 멈출 수 있다 */
  canStop: boolean;
}

interface ProgressContext {
  /** 꺼진 채 다시 연 앱은 기기 상태가 아직 비어 있어도, 저장해 둔 업로드가 같으면 이 기기의 가져오기다 */
  hasStoredSession: boolean;
  isOnline: boolean;
}

export function getProgressView(
  todoImport: TodoImport,
  snapshot: TodoImportUploadSnapshot,
  { hasStoredSession, isOnline }: ProgressContext,
): ProgressView {
  // 시작 직후(아직 가져오기 id를 모르는 순간)도 이 기기가 보내는 중이다
  const isThisImport =
    snapshot.stage === 'starting' ||
    ('importId' in snapshot && snapshot.importId === todoImport.id);
  const localSnapshot: TodoImportUploadSnapshot = isThisImport ? snapshot : { stage: 'idle' };
  // 오프라인이면 이 기기의 업로드도 아직 이어지지 않아 다른 기기로 오해하지 않게 오프라인 안내만 보인다
  const isUploadingOnline = isOnline && TodoImportPolicy.canCancel(todoImport);
  const pauseReason =
    isUploadingOnline && localSnapshot.stage === 'paused' ? localSnapshot.reason : null;
  const deviceUpload = toDeviceUpload(localSnapshot, hasStoredSession);
  const base = {
    pauseReason,
    isSentElsewhere: isUploadingOnline && deviceUpload === 'elsewhere',
    // 오프라인이면 멈춤 요청도 닿지 않아 오프라인 안내만 보인다
    canStop: isOnline && TodoImportPolicy.canStop(todoImport, deviceUpload),
  };

  return match(todoImport.status)
    .with('UPLOADING', () =>
      match(localSnapshot)
        .returnType<ProgressView>()
        .with({ stage: 'uploading' }, ({ uploadedChunkCount, chunkCount }) => ({
          ...base,
          stage: 'uploading',
          ratio: chunkCount === 0 ? 0 : (uploadedChunkCount / chunkCount) * UPLOAD_SHARE,
        }))
        .with({ stage: 'committing' }, () => ({
          ...base,
          // 다 보냈고 서버가 만들 차례를 기다린다. 이어지는 QUEUED와 같은 모양이다
          stage: 'queued',
          ratio: UPLOAD_SHARE,
        }))
        .with({ stage: P.union('idle', 'starting', 'reading') }, () => ({
          ...base,
          stage: 'reading',
          ratio: 0,
        }))
        // 멈췄거나 서버가 받지 않았다. 하는 일이 없어 읽는 중처럼 보이지 않게 한다
        .with({ stage: P.union('paused', 'failed') }, () => ({
          ...base,
          stage: null,
          ratio: 0,
        }))
        .exhaustive(),
    )
    .with(P.union('QUEUED', 'RUNNING', 'UNDOING'), (status) => ({
      ...base,
      stage: status === 'QUEUED' ? ('queued' as const) : ('creating' as const),
      ratio:
        UPLOAD_SHARE + TodoImportPolicy.calculateProcessedRatio(todoImport) * (1 - UPLOAD_SHARE),
    }))
    .with(P.union('COMPLETED', 'FAILED', 'CANCELED', 'ABANDONED', 'UNDONE'), () => ({
      ...base,
      stage: null,
      ratio: 1,
    }))
    .exhaustive();
}

// 거절돼 끝났어도 서버에는 업로드 중으로 남고(failed), 다시 연 앱은 저장해 둔 업로드가 있으면 이어 보낸다(sending)
function toDeviceUpload(
  snapshot: TodoImportUploadSnapshot,
  hasStoredSession: boolean,
): TodoImportDeviceUpload {
  return match(snapshot)
    .returnType<TodoImportDeviceUpload>()
    .with({ stage: 'paused' }, () => 'paused')
    .with({ stage: 'failed' }, () => 'failed')
    .with({ stage: 'idle' }, () => (hasStoredSession ? 'sending' : 'elsewhere'))
    .with({ stage: P.union('starting', 'reading', 'uploading', 'committing') }, () => 'sending')
    .exhaustive();
}
