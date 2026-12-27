/**
 * @jest-environment <rootDir>/jest.time-zone-environment.cjs
 * @time-zone Asia/Seoul
 */
import '@src/shared/i18n/init';
import type { ReportStatus as ReportStatusDto } from '@aido/api/contracts/ai/v1';
import { ErrorCode, type ErrorCodeType } from '@aido/api/errors';
import type { ApiError } from '@src/core/errors/api-error';
import { fail, ok, type Result } from '@src/core/errors/result';
import { createConsentDto } from '@src/features/identity/consent/__tests__/consent.fixtures';
import { MINUTE_MS, SECOND_MS } from '@src/shared/constants/time-units';
import { ServerError } from '@src/shared/errors';
import {
  createApiError,
  createRouteParamsFake,
  createTestDi,
  setupFakeTimersPerTest,
} from '@src/testing/core';
import { renderScreen } from '@src/testing/render';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import ReportsScreen from '../../../../../app/(app)/(tabs)/(me,todos)/reports/index';
import { createReportStatusDto } from './report.fixtures';
import { createReportHttpClient, REPORT_NOW, WEEKLY_REPORT } from './report.test-utils';

setupFakeTimersPerTest({ now: REPORT_NOW, doNotFake: ['nextTick'] });

type FirstReportDto = ReportStatusDto['firstReport'];

const AVAILABLE: FirstReportDto = { state: 'AVAILABLE', reportId: null };
const NO_ACTIVITY: FirstReportDto = { state: 'NO_ACTIVITY', reportId: null };
const CREATED: FirstReportDto = { state: 'USED', reportId: WEEKLY_REPORT.id };
const FIRST_REPORT_HREF = {
  pathname: '/reports/[reportId]',
  params: { reportId: String(WEEKLY_REPORT.id) },
};

interface RenderOptions {
  firstReport?: FirstReportDto;
  /** 만들기 응답. 던지거나 실패하면 만들지 못한 것이다 */
  create?: () => Promise<Result<unknown, ApiError>>;
  /** 응답과 상관없이 서버에는 리포트가 저장됐다 */
  isSavedOnServer?: boolean;
  hasAiConsent?: boolean;
}

/** 무료 계정으로 연 리포트 화면. 상태 조회는 서버에 저장된 결과를 그대로 준다 */
async function renderFirstReport({
  firstReport = AVAILABLE,
  create = async () => ok({ report: WEEKLY_REPORT }),
  isSavedOnServer = false,
  hasAiConsent = true,
}: RenderOptions = {}) {
  let savedFirstReport = firstReport;
  const httpClient = createReportHttpClient({
    tier: 'FREE',
    get: {
      'v1/ai/reports/status': async () =>
        ok({ status: createReportStatusDto({ firstReport: savedFirstReport }) }),
      ...(!hasAiConsent && { 'v1/auth/consent': ok(createConsentDto()) }),
    },
  });
  httpClient.post.mockImplementation(async () => {
    if (isSavedOnServer) {
      savedFirstReport = CREATED;
    }
    return create();
  });
  createRouteParamsFake({});
  await renderScreen(<ReportsScreen />, {
    di: createTestDi({ ports: { httpClient } }),
    withLocalDate: true,
    withOverlay: true,
  });
  return {
    httpClient,
    changeFirstReport: (next: FirstReportDto) => {
      savedFirstReport = next;
    },
  };
}

async function pressCreate() {
  const create = await screen.findByRole('button', { name: '내 첫 리포트 만들기' });
  await act(async () => {
    await fireEvent.press(create);
    await fireEvent.press(create);
  });
}

describe('무료 계정의 첫 리포트', () => {
  it('지난주 할 일이 없는 새 사용자에게는 만들기 버튼 없이 언제 만들 수 있는지 알린다', async () => {
    // When
    await renderFirstReport({ firstReport: NO_ACTIVITY });

    // Then
    expect(await screen.findByTestId('first-report-upcoming')).toBeOnTheScreen();
    expect(screen.queryByTestId('first-report-create')).not.toBeOnTheScreen();
  });

  it('화면을 켜 둔 채 월요일이 되면 만들기 버튼이 나온다', async () => {
    // Given
    // 서울 일요일 11월 29일 23:59
    jest.setSystemTime(new Date('2026-11-29T14:59:00.000Z'));
    const { changeFirstReport } = await renderFirstReport({ firstReport: NO_ACTIVITY });
    await screen.findByTestId('first-report-upcoming');

    // When
    changeFirstReport(AVAILABLE);
    await act(async () => jest.advanceTimersByTimeAsync(MINUTE_MS + SECOND_MS));

    // Then
    expect(await screen.findByTestId('first-report-create')).toBeOnTheScreen();
    expect(screen.queryByTestId('first-report-upcoming')).not.toBeOnTheScreen();
  });

  it('두 번 눌러도 한 번만 만들고 만든 리포트를 바로 연다', async () => {
    // Given
    const { httpClient } = await renderFirstReport({ isSavedOnServer: true });

    // When
    await pressCreate();

    // Then
    await waitFor(() => expect(router.navigate).toHaveBeenCalledWith(FIRST_REPORT_HREF));
    expect(httpClient.post.mock.calls.map(([path]) => path)).toEqual(['v1/ai/reports/first']);
    expect(await screen.findByRole('button', { name: '리포트 보기' })).toBeOnTheScreen();
  });

  it('이미 만들었으면 만들기 대신 그 리포트를 여는 버튼을 보인다', async () => {
    // Given
    await renderFirstReport({ firstReport: CREATED });
    const open = await screen.findByRole('button', { name: '리포트 보기' });

    // When
    await act(async () => fireEvent.press(open));

    // Then
    expect(router.navigate).toHaveBeenCalledWith(FIRST_REPORT_HREF);
    expect(screen.queryByTestId('first-report-create')).not.toBeOnTheScreen();
  });

  it('기회를 썼고 열 리포트도 없으면 첫 리포트를 권하지 않는다', async () => {
    // When
    await renderFirstReport({ firstReport: { state: 'USED', reportId: null } });

    // Then
    expect(await screen.findByTestId('report-free-subscribe')).toBeOnTheScreen();
    expect(screen.queryByTestId('first-report-create')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('first-report-open')).not.toBeOnTheScreen();
  });

  it.each<{ label: string; code: ErrorCodeType; message: RegExp }>([
    {
      label: '지난주에 할 일이 없음',
      code: ErrorCode.AI_1319,
      message: /^지난주에 적은 할 일이 없어서 .* 무료 기회는 그대로 남아 있어요\.$/,
    },
    {
      label: 'AI가 답을 다 쓰지 못함',
      code: ErrorCode.AI_1302,
      message: /^리포트를 끝까지 쓰지 못했어요\. 무료 기회는 그대로 남아 있으니/,
    },
    {
      label: 'AI 요청이 몰림',
      code: ErrorCode.AI_1310,
      message: /^지금은 AI 기능을 쓸 수 없어요\. 무료 기회는 그대로 남아 있으니/,
    },
  ])('$label이면 까닭과 기회가 남은 것을 알리고 다시 만들 수 있다', async ({ code, message }) => {
    // Given
    await renderFirstReport({ create: async () => fail(createApiError(code)) });

    // When
    await pressCreate();

    // Then
    expect(await screen.findByText(message)).toBeOnTheScreen();
    expect(screen.getByTestId('first-report-create')).toBeEnabled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('504로 끝나도 서버가 만들었으면 상태를 다시 읽어 여는 버튼을 보인다', async () => {
    // Given
    await renderFirstReport({
      isSavedOnServer: true,
      create: () => Promise.reject(new ServerError(504)),
    });

    // When
    await pressCreate();

    // Then
    expect(await screen.findByRole('button', { name: '리포트 보기' })).toBeOnTheScreen();
    expect(screen.queryByTestId('first-report-failure')).not.toBeOnTheScreen();
  });

  it('504로 끝나고 만들어지지 않았으면 기회가 남았다고 단정하지 않고 다시 누를 수 있게 둔다', async () => {
    // Given
    await renderFirstReport({ create: () => Promise.reject(new ServerError(504)) });

    // When
    await pressCreate();

    // Then
    expect(await screen.findByText(/만들어졌는지 확인하지 못했어요/)).toBeOnTheScreen();
    expect(screen.getByTestId('first-report-create')).toBeEnabled();
  });

  it('AI 동의가 없으면 먼저 묻고, 나중에를 누르면 보내지 않는다', async () => {
    // Given
    const { httpClient } = await renderFirstReport({ hasAiConsent: false });

    // When
    await pressCreate();
    const later = await screen.findByTestId('ai-consent-later');
    await act(async () => fireEvent.press(later));

    // Then
    expect(httpClient.post).not.toHaveBeenCalled();
    expect(screen.getByTestId('first-report-create')).toBeEnabled();
  });

  it('서버가 동의가 없다고 막으면 까닭을 알리고, 다시 누르면 보내기 전에 동의를 묻는다', async () => {
    // Given
    const { httpClient } = await renderFirstReport({
      create: async () => fail(createApiError(ErrorCode.AI_1311)),
    });
    await pressCreate();
    await screen.findByText(/동의해야 만들 수 있어요/);

    // When
    await act(async () => jest.advanceTimersByTime(1_000));
    await pressCreate();

    // Then
    expect(await screen.findByTestId('ai-consent-later')).toBeOnTheScreen();
    expect(httpClient.post).toHaveBeenCalledTimes(1);
  });
});
