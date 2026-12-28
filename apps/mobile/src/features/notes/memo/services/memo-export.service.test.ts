import { ok } from '@src/core/errors/result';
import { createAuthTokensDto } from '@src/features/identity/auth/__tests__/auth.fixtures';
import { createUser } from '@src/features/identity/user/__tests__/user.fixtures';
import { USER_QUERY_KEYS } from '@src/features/identity/user/queries/user-query-keys';
import { NetworkError } from '@src/shared/errors';
import {
  createHttpClientStub,
  createLocalFileSystemFake,
  createMemorySyncStorage,
  createMemoryTokenStore,
  createPendingResponse,
  createSystemShareGatewayStub,
  createTestDi,
} from '@src/testing/core';

import { createMemoDto, createMemoListDto } from '../__tests__/memo.fixtures';
import type { MemoExport } from '../domains/memo-export.model';

const ACCOUNT_ID = createMemoDto().userId;
const OTHER_ACCOUNT_ID = 'clz7x5p8k0001qz0z8z8z8z8b';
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

function holdNextWrite(files: ReturnType<typeof createLocalFileSystemFake>) {
  const started = createPendingResponse(undefined);
  const resume = createPendingResponse(undefined);
  const write = files.writeCacheTextFile;
  files.writeCacheTextFile = async (directory, name, text) => {
    files.writeCacheTextFile = write;
    started.settle();
    await resume.response;
    return write(directory, name, text);
  };
  return { started: started.response, resume: resume.settle };
}

function setup() {
  const httpClient = createHttpClientStub();
  const localFileSystem = createLocalFileSystemFake();
  const systemShare = createSystemShareGatewayStub();
  const draftStorage = createMemorySyncStorage();
  const tokenStore = createMemoryTokenStore(createAuthTokensDto({ userId: ACCOUNT_ID }));
  const di = createTestDi({
    ports: { httpClient, localFileSystem, systemShare, draftStorage, tokenStore },
  });
  const setAccount = (id: string) =>
    di.queryClient.setQueryData(USER_QUERY_KEYS.me(), createUser({ id }));
  setAccount(ACCOUNT_ID);
  const formatDocument = ({ memos, unsavedDrafts }: MemoExport) =>
    [...memos, ...unsavedDrafts].map(({ content }) => content).join('|');

  return {
    di,
    httpClient,
    systemShare,
    draftStorage,
    localFileSystem,
    setAccount,
    signIn: async (userId: string) => {
      await di.tokenStore.save(createAuthTokensDto({ userId }));
      di.sessionCleanupService.beforeSignIn();
      setAccount(userId);
    },
    findExportedText: () => localFileSystem.listCacheTextFiles()[0]?.text ?? null,
    exportMemos: (accountId = ACCOUNT_ID) =>
      di.memoExportService.exportMemos({
        accountId,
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
    const { httpClient, systemShare, localFileSystem, exportMemos } = setup();
    httpClient.get.mockResolvedValue(ok(createMemoListDto([createMemoDto({ content: '장보기' })])));

    // When
    const result = await exportMemos();

    // Then
    expect(result).toEqual({ status: 'opened', memoCount: 1 });
    const [file] = localFileSystem.listCacheTextFiles();
    expect(file?.text).toBe('장보기');
    expect(file?.uri.split('/').at(-1)).toBe(FILE_NAME);
    expect(systemShare.shareTextFile).toHaveBeenCalledWith(file?.uri, {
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
    seedReleasedDraft(draftStorage, `${ACCOUNT_ID}:memo:create`, '새로 쓰던 글', now - 2_000);
    seedReleasedDraft(draftStorage, `${ACCOUNT_ID}:memo:edit:7`, '고치던 글', now - 1_000);
    seedReleasedDraft(draftStorage, `${ACCOUNT_ID}:memo:edit:1`, '장보기');
    seedReleasedDraft(draftStorage, `${ACCOUNT_ID}:memo-create-request:create`, '보내던 글');
    seedReleasedDraft(draftStorage, `${OTHER_ACCOUNT_ID}:memo:create`, '남의 글');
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

  it('공유 가능 여부를 기다리다 계정이 바뀌면 새 계정으로 메모를 요청하지 않는다', async () => {
    // Given
    const { httpClient, systemShare, setAccount, exportMemos } = setup();
    const availability = createPendingResponse(true);
    systemShare.isFileShareAvailable.mockReturnValue(availability.response);
    const exporting = exportMemos();

    // When
    setAccount(OTHER_ACCOUNT_ID);
    availability.settle();

    // Then
    await expect(exporting).resolves.toEqual({ status: 'signed-out' });
    expect(httpClient.get).not.toHaveBeenCalled();
    expect(systemShare.shareTextFile).not.toHaveBeenCalled();
  });

  it('첫 쪽을 받는 사이 세션이 끝나고 같은 계정으로 돌아와도 다음 쪽을 받지 않는다', async () => {
    // Given
    const { di, httpClient, signIn, systemShare, findExportedText, exportMemos } = setup();
    httpClient.get.mockImplementationOnce(async () => {
      await di.tokenStore.clear();
      di.sessionCleanupService.afterSessionExpired();
      await signIn(ACCOUNT_ID);
      return ok(createMemoListDto([createMemoDto()], { nextCursor: 1 }));
    });

    // When
    const result = await exportMemos();

    // Then
    expect(result).toEqual({ status: 'signed-out' });
    expect(httpClient.get).toHaveBeenCalledTimes(1);
    expect(findExportedText()).toBeNull();
    expect(systemShare.shareTextFile).not.toHaveBeenCalled();
  });

  it('로그아웃 뒤 같은 계정으로 로그인해도 뒤늦게 쓴 파일은 지우고 공유하지 않는다', async () => {
    // Given
    const { di, httpClient, localFileSystem, signIn, systemShare, exportMemos } = setup();
    httpClient.get.mockResolvedValue(ok(createMemoListDto([createMemoDto()])));
    const write = holdNextWrite(localFileSystem);
    const exporting = exportMemos();
    await write.started;

    // When
    await di.tokenStore.clear();
    di.sessionCleanupService.afterSignedOut();
    await signIn(ACCOUNT_ID);
    write.resume();

    // Then
    await expect(exporting).resolves.toEqual({ status: 'signed-out' });
    expect(localFileSystem.listCacheTextFiles()).toEqual([]);
    expect(systemShare.shareTextFile).not.toHaveBeenCalled();
  });

  it('이전 계정이 늦게 쓴 파일을 지워도 새 계정이 공유한 파일은 그대로 남는다', async () => {
    // Given
    const { di, httpClient, localFileSystem, signIn, systemShare, exportMemos } = setup();
    httpClient.get
      .mockResolvedValueOnce(ok(createMemoListDto([createMemoDto({ content: '이전 글' })])))
      .mockResolvedValueOnce(
        ok(createMemoListDto([createMemoDto({ userId: OTHER_ACCOUNT_ID, content: '새 글' })])),
      );
    const write = holdNextWrite(localFileSystem);
    const previous = exportMemos();
    await write.started;

    // When
    await di.tokenStore.clear();
    di.sessionCleanupService.afterSignedOut();
    await signIn(OTHER_ACCOUNT_ID);
    const current = await exportMemos(OTHER_ACCOUNT_ID);
    write.resume();

    // Then
    await expect(previous).resolves.toEqual({ status: 'signed-out' });
    expect(current).toEqual({ status: 'opened', memoCount: 1 });
    expect(systemShare.shareTextFile).toHaveBeenCalledTimes(1);
    expect(localFileSystem.listCacheTextFiles()).toEqual([
      { uri: systemShare.shareTextFile.mock.calls[0]?.[0], text: '새 글' },
    ]);
  });

  it('공유 창을 열지 못하면 오류를 알리고 파일을 지운다', async () => {
    // Given
    const { httpClient, localFileSystem, systemShare, exportMemos } = setup();
    httpClient.get.mockResolvedValue(ok(createMemoListDto([createMemoDto()])));
    const error = new Error('공유 불가');
    systemShare.shareTextFile.mockRejectedValue(error);

    // When
    const exporting = exportMemos();

    // Then
    await expect(exporting).rejects.toBe(error);
    expect(localFileSystem.listCacheTextFiles()).toEqual([]);
  });

  it('공유 창이 열린 동안 세션이 끝나면 파일과 이전 메모 수를 남기지 않는다', async () => {
    // Given
    const { di, httpClient, localFileSystem, systemShare, exportMemos } = setup();
    httpClient.get.mockResolvedValue(ok(createMemoListDto([createMemoDto()])));
    systemShare.shareTextFile.mockImplementationOnce(() => di.tokenStore.clear());

    // When
    const result = await exportMemos();

    // Then
    expect(systemShare.shareTextFile).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ status: 'signed-out' });
    expect(localFileSystem.listCacheTextFiles()).toEqual([]);
  });

  it.each(['afterSignedOut', 'afterSessionExpired'] as const)(
    '세션이 끝나면(%s) 공유했던 파일과 이전 버전의 파일을 지운다',
    async (cleanup) => {
      // Given
      const { di, httpClient, localFileSystem, exportMemos } = setup();
      httpClient.get.mockResolvedValue(ok(createMemoListDto([createMemoDto()])));
      await exportMemos();
      await localFileSystem.writeCacheTextFile([], FILE_NAME, '이전 버전의 글');
      await localFileSystem.writeCacheTextFile([], 'other.txt', '다른 파일');

      // When
      di.sessionCleanupService[cleanup]();

      // Then
      expect(localFileSystem.findCacheText('other.txt')).toBe('다른 파일');
      expect(localFileSystem.listCacheTextFiles()).toHaveLength(1);
    },
  );
});
