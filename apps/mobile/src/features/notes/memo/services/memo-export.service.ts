import { unwrap } from '@src/core/errors/result';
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
/** 서버가 한 번에 주는 가장 큰 쪽 */
const EXPORT_PAGE_SIZE = 200;

export type MemoExportResult =
  | { status: 'opened'; memoCount: number }
  | { status: 'empty' }
  | { status: 'unsupported' }
  | { status: 'signed-out' };

interface MemoExportServicePorts {
  memoApi: Pick<MemoApi, 'getMemos'>;
  drafts: Pick<DraftService, 'restoreAll'>;
  files: Pick<LocalFileSystem, 'writeCacheTextFile' | 'removeCacheFile'>;
  systemShare: Pick<SystemShareGateway, 'isFileShareAvailable' | 'shareTextFile'>;
  readSignOutEpoch: () => number;
}

interface ExportMemosInput {
  accountId: string;
  /** 사용자 언어로 글 하나를 만든다 */
  formatDocument: (memoExport: MemoExport) => string;
  dialogTitle: string;
}

/** 저장한 메모와 이 기기에 남은 쓰다 만 글을 글 파일 하나로 만들어 공유 시트에 건넨다 */
export class MemoExportService {
  readonly #memoApi: MemoExportServicePorts['memoApi'];
  readonly #drafts: MemoExportServicePorts['drafts'];
  readonly #files: MemoExportServicePorts['files'];
  readonly #systemShare: MemoExportServicePorts['systemShare'];
  readonly #readSignOutEpoch: MemoExportServicePorts['readSignOutEpoch'];

  constructor({ memoApi, drafts, files, systemShare, readSignOutEpoch }: MemoExportServicePorts) {
    this.#memoApi = memoApi;
    this.#drafts = drafts;
    this.#files = files;
    this.#systemShare = systemShare;
    this.#readSignOutEpoch = readSignOutEpoch;
  }

  /** 한 쪽이라도 받지 못하면 던진다. 일부만 담긴 파일을 전부라고 건네지 않는다 */
  exportMemos = async ({
    accountId,
    formatDocument,
    dialogTitle,
  }: ExportMemosInput): Promise<MemoExportResult> => {
    const startedEpoch = this.#readSignOutEpoch();
    if (!(await this.#systemShare.isFileShareAvailable())) {
      return { status: 'unsupported' };
    }

    const memos = await this.#getAllMemos();
    // 받는 동안 로그아웃했으면 다음 사람 앞에서 앞사람의 메모를 열지 않는다
    if (this.#readSignOutEpoch() !== startedEpoch) {
      return { status: 'signed-out' };
    }
    const memoExport = createMemoExport(memos, findMemoDrafts(this.#drafts, accountId));
    if (MemoExportPolicy.isEmpty(memoExport)) {
      return { status: 'empty' };
    }

    const fileUri = await this.#files.writeCacheTextFile(
      EXPORT_FILE_NAME,
      formatDocument(memoExport),
    );
    await this.#systemShare.shareTextFile(fileUri, { dialogTitle });
    return { status: 'opened', memoCount: memos.length };
  };

  /** Android는 받는 앱이 시트가 닫힌 뒤에 파일을 읽어 공유가 끝나도 바로 지우지 못한다. 로그아웃 때 지운다 */
  removeExportedFile = (): void => {
    this.#files.removeCacheFile(EXPORT_FILE_NAME);
  };

  #getAllMemos = async (): Promise<Memo[]> => {
    const memos: Memo[] = [];
    let cursor: number | undefined;
    do {
      const page = unwrap(await this.#memoApi.getMemos({ cursor, size: EXPORT_PAGE_SIZE }));
      memos.push(...page.items);
      cursor = getNextCursor(page);
    } while (cursor != null);

    // 받는 사이 다른 기기가 고정을 바꾸면 같은 메모가 다음 쪽에 또 온다
    return uniqBy(memos, ({ id }) => id);
  };
}
