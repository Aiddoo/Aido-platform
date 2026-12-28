import { PAGE_SIZE } from '@aido/api/vocabulary';
import { unwrap } from '@src/core/errors/result';
import type { IdGenerator } from '@src/core/ports/id-generator';
import type { LocalFileSystem } from '@src/core/ports/local-file-system';
import type { SystemShareGateway } from '@src/core/ports/system-share-gateway';
import type { DraftService } from '@src/shared/draft/draft.service';
import { getNextCursor } from '@src/shared/query/cursor-page';
import { uniqBy } from 'es-toolkit';

import type { MemoApi } from '../apis/memo.api';
import { createMemoExport, type MemoExport, MemoExportPolicy } from '../domains/memo-export.model';
import type { Memo } from '../domains/memo.model';
import { findMemoDrafts } from '../utils/memo-draft';

const EXPORT_FILE_NAME = 'aido-memos.txt';
const EXPORT_DIRECTORY = 'memo-exports';

export type MemoExportResult =
  | { status: 'opened'; memoCount: number }
  | { status: 'empty' }
  | { status: 'unsupported' }
  | { status: 'signed-out' };

interface MemoExportServicePorts {
  memoApi: Pick<MemoApi, 'getMemos'>;
  drafts: Pick<DraftService, 'restoreAll'>;
  files: Pick<LocalFileSystem, 'writeCacheTextFile' | 'removeCacheFile' | 'removeCacheDirectory'>;
  systemShare: Pick<SystemShareGateway, 'isFileShareAvailable' | 'shareTextFile'>;
  idGenerator: IdGenerator;
  readSessionEpoch: () => number;
  readSignOutEpoch: () => number;
  readAccountId: () => string | null;
}

interface ExportMemosInput {
  accountId: string;
  /** 사용자 언어로 글 하나를 만든다 */
  formatDocument: (memoExport: MemoExport) => string;
  dialogTitle: string;
}

/** 저장한 메모와 이 기기에 남은 쓰다 만 글을 글 파일 하나로 만들어 공유 시트에 건넨다 */
export class MemoExportService {
  readonly #ports: MemoExportServicePorts;

  constructor(ports: MemoExportServicePorts) {
    this.#ports = ports;
  }

  /** 한 쪽이라도 받지 못하면 던진다. 일부만 담긴 파일을 전부라고 건네지 않는다 */
  exportMemos = async ({
    accountId,
    formatDocument,
    dialogTitle,
  }: ExportMemosInput): Promise<MemoExportResult> => {
    const { readSessionEpoch, readSignOutEpoch, readAccountId, systemShare } = this.#ports;
    const sessionEpoch = readSessionEpoch();
    const signOutEpoch = readSignOutEpoch();
    const isCurrent = () =>
      readSessionEpoch() === sessionEpoch &&
      readSignOutEpoch() === signOutEpoch &&
      readAccountId() === accountId;
    if (!isCurrent()) {
      return { status: 'signed-out' };
    }

    const isAvailable = await systemShare.isFileShareAvailable();
    if (!isCurrent()) {
      return { status: 'signed-out' };
    }
    if (!isAvailable) {
      return { status: 'unsupported' };
    }

    const memos = await this.#listAllMemos(isCurrent);
    if (memos == null || !isCurrent()) {
      return { status: 'signed-out' };
    }
    const memoExport = createMemoExport(memos, findMemoDrafts(this.#ports.drafts, accountId));
    if (MemoExportPolicy.isEmpty(memoExport)) {
      return { status: 'empty' };
    }

    const { files, idGenerator } = this.#ports;
    const text = formatDocument(memoExport);
    // 앞 세션의 늦은 쓰기와 삭제가 새 파일에 닿지 않게 공유마다 경로를 나눈다
    const directory = [EXPORT_DIRECTORY, idGenerator.create()] as const;
    this.removeExportedFiles();
    let keepFileForReceiver = false;
    try {
      const fileUri = await files.writeCacheTextFile(directory, EXPORT_FILE_NAME, text);
      if (!isCurrent()) {
        return { status: 'signed-out' };
      }
      await systemShare.shareTextFile(fileUri, { dialogTitle });
      if (!isCurrent()) {
        return { status: 'signed-out' };
      }
      keepFileForReceiver = true;
      return { status: 'opened', memoCount: memos.length };
    } catch (error) {
      if (!isCurrent()) {
        return { status: 'signed-out' };
      }
      throw error;
    } finally {
      if (!keepFileForReceiver) {
        files.removeCacheDirectory(directory);
      }
    }
  };

  /** Android는 받는 앱이 시트를 닫은 뒤에 읽기도 해 다음 내보내기나 세션 종료 때 지운다 */
  removeExportedFiles = (): void => {
    const { files } = this.#ports;
    try {
      files.removeCacheDirectory([EXPORT_DIRECTORY]);
    } finally {
      files.removeCacheFile(EXPORT_FILE_NAME);
    }
  };

  #listAllMemos = async (isCurrent: () => boolean): Promise<Memo[] | null> => {
    const memos: Memo[] = [];
    let cursor: number | undefined;
    do {
      const result = await this.#ports.memoApi.getMemos({ cursor, size: PAGE_SIZE.MAX });
      if (!isCurrent()) {
        return null;
      }
      const page = unwrap(result);
      memos.push(...page.items);
      cursor = getNextCursor(page);
    } while (cursor != null);

    // 받는 사이 다른 기기가 고정을 바꾸면 같은 메모가 다음 쪽에 또 온다
    return uniqBy(memos, ({ id }) => id);
  };
}
