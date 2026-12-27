import { ok } from '@src/core/errors/result';
import { NetworkError } from '@src/shared/errors';
import {
  createHttpClientStub,
  createLocalFileSystemFake,
  createMemorySyncStorage,
  createSystemShareGatewayStub,
  createTestDi,
} from '@src/testing/core';

import { createMemoDto, createMemoListDto } from '../__tests__/memo.fixtures';
import type { MemoExport } from '../domains/memo-export.model';

const ACCOUNT_ID = 'account-1';
const FILE_NAME = 'aido-memos.txt';

/** 1.19.0이 기기에 남긴 메모 초안 원문. 키 끝이 새 메모는 create, 고치던 메모는 edit:번호다 */
function seedReleasedDraft(
  storage: ReturnType<typeof createMemorySyncStorage>,
  key: string,
  content: string,
  savedAt = Date.now(),
) {
  storage.set(
    `aido_draft_v1:${key}`,
    JSON.stringify({ value: { content }, savedAt, sourceUpdatedAt: null }),
  );
}

function setup() {
  const httpClient = createHttpClientStub();
  const localFileSystem = createLocalFileSystemFake();
  const systemShare = createSystemShareGatewayStub();
  const draftStorage = createMemorySyncStorage();
  const di = createTestDi({ ports: { httpClient, localFileSystem, systemShare, draftStorage } });
  const formatDocument = ({ memos, unsavedDrafts }: MemoExport) =>
    [...memos, ...unsavedDrafts].map(({ content }) => content).join('|');

  return {
    di,
    httpClient,
    systemShare,
    draftStorage,
    findExportedText: () => localFileSystem.findCacheText(FILE_NAME),
    exportMemos: () =>
      di.memoExportService.exportMemos({
        accountId: ACCOUNT_ID,
        formatDocument,
        dialogTitle: '메모 내보내기',
      }),
  };
}

describe('MemoExportService', () => {
  it('메모가 하나도 없으면 파일을 만들지도 공유 창을 열지도 않는다', async () => {
    // Given
    const { httpClient, systemShare, findExportedText, exportMemos } = setup();
    httpClient.get.mockResolvedValue(ok(createMemoListDto([])));

    // When
    const result = await exportMemos();

    // Then
    expect(result).toEqual({ status: 'empty' });
    expect(findExportedText()).toBeNull();
    expect(systemShare.shareTextFile).not.toHaveBeenCalled();
  });

  it('메모 하나를 글 파일로 만들어 공유 창에 건넨다', async () => {
    // Given
    const { httpClient, systemShare, findExportedText, exportMemos } = setup();
    httpClient.get.mockResolvedValue(ok(createMemoListDto([createMemoDto({ content: '장보기' })])));

    // When
    const result = await exportMemos();

    // Then
    expect(result).toEqual({ status: 'opened', memoCount: 1 });
    expect(findExportedText()).toBe('장보기');
    expect(systemShare.shareTextFile).toHaveBeenCalledWith(`file:///cache/${FILE_NAME}`, {
      dialogTitle: '메모 내보내기',
    });
  });

  it('여러 쪽을 끝까지 받고, 받는 사이 자리가 바뀌어 다시 온 메모는 한 번만 담는다', async () => {
    // Given
    const { httpClient, findExportedText, exportMemos } = setup();
    httpClient.get
      .mockResolvedValueOnce(
        ok(
          createMemoListDto(
            [createMemoDto({ id: 3, content: '셋' }), createMemoDto({ id: 2, content: '둘' })],
            { nextCursor: 2 },
          ),
        ),
      )
      .mockResolvedValueOnce(
        ok(
          createMemoListDto([
            createMemoDto({ id: 2, content: '둘' }),
            createMemoDto({ id: 1, content: '하나' }),
          ]),
        ),
      );

    // When
    const result = await exportMemos();

    // Then
    expect(result).toEqual({ status: 'opened', memoCount: 3 });
    expect(findExportedText()).toBe('셋|둘|하나');
    expect(httpClient.get.mock.calls.map(([, config]) => config?.params?.cursor)).toEqual([
      undefined,
      2,
    ]);
  });

  it('한도까지 채운 메모 스무 개도 글자를 자르지 않는다', async () => {
    // Given
    const { httpClient, findExportedText, exportMemos } = setup();
    const contents = Array.from({ length: 20 }, (_, index) =>
      `${index}`.padEnd(5_000, '가나다라 😺\n'),
    );
    httpClient.get.mockResolvedValue(
      ok(
        createMemoListDto(
          contents.map((content, index) => createMemoDto({ id: index + 1, content })),
        ),
      ),
    );

    // When
    await exportMemos();

    // Then
    expect(findExportedText()).toBe(contents.join('|'));
  });

  it('다음 쪽을 받다 끊기면 일부만 담긴 파일을 건네지 않고, 다시 누르면 처음부터 받는다', async () => {
    // Given
    const { httpClient, systemShare, findExportedText, exportMemos } = setup();
    const firstPage = ok(
      createMemoListDto([createMemoDto({ id: 2, content: '둘' })], { nextCursor: 2 }),
    );
    const lastPage = ok(createMemoListDto([createMemoDto({ id: 1, content: '하나' })]));
    httpClient.get.mockResolvedValueOnce(firstPage).mockRejectedValueOnce(new NetworkError());

    // When
    const failed = exportMemos();

    // Then
    await expect(failed).rejects.toBeInstanceOf(NetworkError);
    expect(findExportedText()).toBeNull();
    expect(systemShare.shareTextFile).not.toHaveBeenCalled();

    // When
    httpClient.get.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(lastPage);
    const retried = await exportMemos();

    // Then
    expect(retried).toEqual({ status: 'opened', memoCount: 2 });
    expect(findExportedText()).toBe('둘|하나');
  });

  it('1.19.0에서 쓰다 만 글은 새 메모와 고치던 메모 모두 끝에 담고, 다른 계정의 글은 담지 않는다', async () => {
    // Given
    const { httpClient, draftStorage, findExportedText, exportMemos } = setup();
    const now = Date.now();
    seedReleasedDraft(draftStorage, 'account-1:memo:create', '새로 쓰던 글', now - 2_000);
    seedReleasedDraft(draftStorage, 'account-1:memo:edit:7', '고치던 글', now - 1_000);
    seedReleasedDraft(draftStorage, 'account-1:memo:edit:1', '장보기');
    seedReleasedDraft(draftStorage, 'account-1:memo-create-request:create', '보내던 글');
    seedReleasedDraft(draftStorage, 'account-2:memo:create', '남의 글');
    httpClient.get.mockResolvedValue(ok(createMemoListDto([createMemoDto({ content: '장보기' })])));

    // When
    const result = await exportMemos();

    // Then
    expect(result).toEqual({ status: 'opened', memoCount: 1 });
    expect(findExportedText()).toBe('장보기|고치던 글|새로 쓰던 글');
  });

  it('메모를 받는 동안 로그아웃하면 공유 창을 열지 않는다', async () => {
    // Given
    const { di, httpClient, systemShare, findExportedText, exportMemos } = setup();
    httpClient.get.mockImplementation(async () => {
      di.sessionCleanupService.afterSignedOut();
      return ok(createMemoListDto([createMemoDto()]));
    });

    // When
    const result = await exportMemos();

    // Then
    expect(result).toEqual({ status: 'signed-out' });
    expect(findExportedText()).toBeNull();
    expect(systemShare.shareTextFile).not.toHaveBeenCalled();
  });

  it('로그아웃하면 공유하려고 만든 글 파일을 지운다', async () => {
    // Given
    const { di, httpClient, findExportedText, exportMemos } = setup();
    httpClient.get.mockResolvedValue(ok(createMemoListDto([createMemoDto()])));
    await exportMemos();

    // When
    di.sessionCleanupService.afterSignedOut();

    // Then
    expect(findExportedText()).toBeNull();
  });
});
