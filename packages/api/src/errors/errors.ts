import { PLAN_CATALOG } from "../vocabulary/plan-catalog.constants.js";
import { TODO_IMPORT_LIMITS } from "../vocabulary/todo-import.constants.js";
import { TODO_SERIES_LIMITS } from "../vocabulary/todo.constants.js";
import { IDEMPOTENCY_KEY_MAX_LENGTH } from "../vocabulary/voice.constants.js";
import { HttpStatus } from "./http-status.js";
import type { ErrorDefinition } from "./types.js";

/**
 * Numeric 에러 코드
 *
 * 도메인별 코드 범위:
 * - SYS     (0001-0099): 시스템/공통
 * - AUTH    (0100-0199): 인증/JWT
 * - SOCIAL  (0200-0299): 소셜 로그인 공통
 * - KAKAO   (0300-0349): 카카오
 * - APPLE   (0350-0399): 애플
 * - GOOGLE  (0400-0449): 구글
 * - NAVER   (0450-0499): 네이버
 * - EMAIL   (0500-0549): 이메일 인증
 * - USER    (0600-0699): 사용자/계정
 * - SESSION (0700-0749): 세션
 * - TODO    (0800-0849): Todo
 * - TODO_CATEGORY (0850-0899): Todo 카테고리
 * - FOLLOW  (0900-0999): 친구/팔로우
 * - NOTIFICATION (1000-1099): 알림/푸시
 * - NUDGE   (1100-1199): 콕 찌르기
 * - CHEER   (1200-1299): 응원
 * - AI      (1300-1399): AI 서비스
 * - ADMIN   (1400-1499): 관리자
 * - INQUIRY (1500-1599): 문의
 * - SUBSCRIPTION (1600-1699): 구독
 * - PREFERENCE (1700-1799): 설정
 * - ACHIEVEMENT (1800-1899): 주간 달성
 * - WEATHER (1900-1999): 날씨
 * - MEMO    (2000-2099): 메모
 * - INVITE  (2100-2199): 친구 초대
 * - BLOCK   (2200-2249): 사용자 차단
 * - REPORT  (2250-2299): 사용자 신고
 * - TODO_IMPORT (2300-2349): 캘린더 가져오기
 */
export const ErrorCode = {
  // 시스템/공통 (SYS_0001-0099)
  SYS_0001: "SYS_0001",
  SYS_0002: "SYS_0002",
  SYS_0003: "SYS_0003",
  SYS_0004: "SYS_0004",
  /** DB 연결·풀 대기·문장/잠금 시간 초과처럼 잠시 뒤 다시 하면 되는 일시적 과부하 */
  SYS_0005: "SYS_0005",

  // 인증/JWT (AUTH_0100-0199)
  AUTH_0101: "AUTH_0101",
  AUTH_0102: "AUTH_0102",
  AUTH_0103: "AUTH_0103",
  AUTH_0104: "AUTH_0104",
  AUTH_0105: "AUTH_0105",
  AUTH_0106: "AUTH_0106",
  AUTH_0107: "AUTH_0107",
  AUTH_0108: "AUTH_0108",

  // 소셜 로그인 공통 (SOCIAL_0200-0299)
  SOCIAL_0201: "SOCIAL_0201",
  SOCIAL_0202: "SOCIAL_0202",
  SOCIAL_0203: "SOCIAL_0203",
  SOCIAL_0204: "SOCIAL_0204",
  SOCIAL_0205: "SOCIAL_0205",
  SOCIAL_0206: "SOCIAL_0206",

  // 카카오 (KAKAO_0300-0349)
  KAKAO_0301: "KAKAO_0301",
  KAKAO_0302: "KAKAO_0302",
  KAKAO_0303: "KAKAO_0303",
  KAKAO_0304: "KAKAO_0304",
  KAKAO_0305: "KAKAO_0305",
  KAKAO_0306: "KAKAO_0306",
  KAKAO_0307: "KAKAO_0307",
  KAKAO_0308: "KAKAO_0308",

  // 애플 (APPLE_0350-0399)
  APPLE_0351: "APPLE_0351",
  APPLE_0352: "APPLE_0352",
  APPLE_0353: "APPLE_0353",
  APPLE_0354: "APPLE_0354",
  APPLE_0355: "APPLE_0355",
  APPLE_0356: "APPLE_0356",
  APPLE_0357: "APPLE_0357",

  // 구글 (GOOGLE_0400-0449)
  GOOGLE_0401: "GOOGLE_0401",
  GOOGLE_0402: "GOOGLE_0402",
  GOOGLE_0403: "GOOGLE_0403",
  GOOGLE_0404: "GOOGLE_0404",
  GOOGLE_0405: "GOOGLE_0405",
  GOOGLE_0406: "GOOGLE_0406",

  // 네이버 (NAVER_0450-0499)
  NAVER_0451: "NAVER_0451",
  NAVER_0452: "NAVER_0452",
  NAVER_0453: "NAVER_0453",
  NAVER_0454: "NAVER_0454",
  NAVER_0455: "NAVER_0455",
  NAVER_0456: "NAVER_0456",

  // 이메일 인증 (EMAIL_0500-0549)
  EMAIL_0501: "EMAIL_0501",
  EMAIL_0502: "EMAIL_0502",
  EMAIL_0503: "EMAIL_0503",
  EMAIL_0504: "EMAIL_0504",
  EMAIL_0505: "EMAIL_0505",
  EMAIL_0506: "EMAIL_0506",
  EMAIL_0507: "EMAIL_0507",
  EMAIL_0508: "EMAIL_0508",

  // 사용자/계정 (USER_0600-0699)
  USER_0601: "USER_0601",
  USER_0602: "USER_0602",
  USER_0603: "USER_0603",
  USER_0604: "USER_0604",
  USER_0605: "USER_0605",
  USER_0606: "USER_0606",
  USER_0607: "USER_0607",
  USER_0608: "USER_0608",
  USER_0609: "USER_0609",
  USER_0610: "USER_0610",
  USER_0611: "USER_0611",
  USER_0612: "USER_0612",
  USER_0613: "USER_0613",
  USER_0614: "USER_0614",
  USER_0615: "USER_0615",
  USER_0616: "USER_0616",

  // 세션 (SESSION_0700-0749)
  SESSION_0701: "SESSION_0701",
  SESSION_0702: "SESSION_0702",
  SESSION_0703: "SESSION_0703",
  SESSION_0704: "SESSION_0704",

  // 인증 코드 (VERIFY_0750-0799)
  VERIFY_0751: "VERIFY_0751",
  VERIFY_0752: "VERIFY_0752",
  VERIFY_0753: "VERIFY_0753",
  VERIFY_0754: "VERIFY_0754",

  // Todo (TODO_0800-0849)
  TODO_0801: "TODO_0801",
  TODO_0810: "TODO_0810",
  TODO_0811: "TODO_0811",
  TODO_0812: "TODO_0812",
  TODO_0813: "TODO_0813",
  TODO_0821: "TODO_0821",
  TODO_0822: "TODO_0822",
  TODO_0831: "TODO_0831",
  TODO_0832: "TODO_0832",
  TODO_0833: "TODO_0833",
  TODO_0841: "TODO_0841",
  TODO_0842: "TODO_0842",
  TODO_0843: "TODO_0843",
  TODO_0844: "TODO_0844",
  TODO_0845: "TODO_0845",
  TODO_0846: "TODO_0846",
  /** 같은 요청 ID로 다른 할 일 묶음을 보냈습니다 */
  TODO_0847: "TODO_0847",
  /** 일괄 만들기에서 만들 수 없는 줄이 있습니다 */
  TODO_0848: "TODO_0848",

  // Todo 카테고리 (TODO_CATEGORY_0850-0899)
  TODO_CATEGORY_0851: "TODO_CATEGORY_0851",
  TODO_CATEGORY_0852: "TODO_CATEGORY_0852",
  TODO_CATEGORY_0853: "TODO_CATEGORY_0853",
  TODO_CATEGORY_0854: "TODO_CATEGORY_0854",
  TODO_CATEGORY_0855: "TODO_CATEGORY_0855",
  TODO_CATEGORY_0856: "TODO_CATEGORY_0856",
  TODO_CATEGORY_0857: "TODO_CATEGORY_0857",

  // 친구/팔로우 (FOLLOW_0900-0999)
  FOLLOW_0901: "FOLLOW_0901",
  FOLLOW_0902: "FOLLOW_0902",
  FOLLOW_0903: "FOLLOW_0903",
  FOLLOW_0904: "FOLLOW_0904",
  FOLLOW_0905: "FOLLOW_0905",
  FOLLOW_0906: "FOLLOW_0906",
  FOLLOW_0907: "FOLLOW_0907",
  FOLLOW_0908: "FOLLOW_0908",
  FOLLOW_0909: "FOLLOW_0909",
  FOLLOW_0910: "FOLLOW_0910",
  FOLLOW_0911: "FOLLOW_0911",
  FOLLOW_0912: "FOLLOW_0912",

  // 알림/푸시 (NOTIFICATION_1000-1099)
  NOTIFICATION_1001: "NOTIFICATION_1001",
  NOTIFICATION_1002: "NOTIFICATION_1002",
  NOTIFICATION_1003: "NOTIFICATION_1003",
  NOTIFICATION_1004: "NOTIFICATION_1004",
  NOTIFICATION_1005: "NOTIFICATION_1005",
  NOTIFICATION_1006: "NOTIFICATION_1006",
  NOTIFICATION_1007: "NOTIFICATION_1007",

  // 콕 찌르기 (NUDGE_1100-1199)
  NUDGE_1101: "NUDGE_1101",
  NUDGE_1102: "NUDGE_1102",
  NUDGE_1103: "NUDGE_1103",
  NUDGE_1104: "NUDGE_1104",
  NUDGE_1105: "NUDGE_1105",
  NUDGE_1106: "NUDGE_1106",
  NUDGE_1107: "NUDGE_1107",
  NUDGE_1108: "NUDGE_1108",
  NUDGE_1109: "NUDGE_1109",
  NUDGE_1110: "NUDGE_1110",
  /** 서버 설정으로 콕 답장·감사가 꺼졌다. 1.15.1 이하 앱은 같은 경우에 NUDGE_1105를 받는다 */
  NUDGE_1111: "NUDGE_1111",

  // 응원 (CHEER_1200-1299)
  CHEER_1201: "CHEER_1201",
  CHEER_1202: "CHEER_1202",
  CHEER_1203: "CHEER_1203",
  CHEER_1204: "CHEER_1204",
  CHEER_1205: "CHEER_1205",

  // AI 서비스 (AI_1300-1399)
  AI_1301: "AI_1301",
  AI_1302: "AI_1302",
  AI_1303: "AI_1303",
  AI_1304: "AI_1304",
  AI_1305: "AI_1305",
  AI_1306: "AI_1306",
  AI_1307: "AI_1307",
  AI_1308: "AI_1308",
  AI_1309: "AI_1309",
  AI_1310: "AI_1310",
  /** AI 데이터 처리 동의가 필요합니다 */
  AI_1311: "AI_1311",
  /** 녹음이 한 번에 정리할 수 있는 길이를 넘었습니다 */
  AI_1312: "AI_1312",
  /** 이번 달 말로 메모하기를 다 썼습니다 */
  AI_1313: "AI_1313",
  /** 같은 요청을 아직 처리하고 있습니다 */
  AI_1314: "AI_1314",
  /** 저장할 계획이 올바르지 않습니다 */
  AI_1315: "AI_1315",
  /** Idempotency-Key 헤더가 필요합니다 */
  AI_1316: "AI_1316",
  /** 같은 Idempotency-Key로 다른 요청을 보냈습니다 */
  AI_1318: "AI_1318",

  // 관리자 (ADMIN_1400-1499)
  /** 관리자 권한이 필요합니다 */
  ADMIN_1401: "ADMIN_1401",
  /** 알림 대상 사용자가 없습니다 */
  ADMIN_1402: "ADMIN_1402",
  /** 유효하지 않은 필터 조건입니다 */
  ADMIN_1403: "ADMIN_1403",
  /** 브로드캐스트 캠페인을 찾을 수 없습니다 */
  ADMIN_1404: "ADMIN_1404",
  /** 같은 요청 ID로 다른 내용의 브로드캐스트가 이미 접수되었습니다 */
  ADMIN_1405: "ADMIN_1405",
  // 문의 (INQUIRY_1500-1599)
  /** 문의 이메일 발송에 실패했습니다 */
  INQUIRY_1501: "INQUIRY_1501",

  // 구독 (SUBSCRIPTION_1600-1699)
  SUBSCRIPTION_1601: "SUBSCRIPTION_1601",
  SUBSCRIPTION_1602: "SUBSCRIPTION_1602",
  SUBSCRIPTION_1603: "SUBSCRIPTION_1603",
  SUBSCRIPTION_1604: "SUBSCRIPTION_1604",
  SUBSCRIPTION_1605: "SUBSCRIPTION_1605",

  // 설정 (PREFERENCE_1700-1799)
  PREFERENCE_1701: "PREFERENCE_1701",
  PREFERENCE_1702: "PREFERENCE_1702",

  // 주간 달성 (ACHIEVEMENT_1800-1899)
  ACHIEVEMENT_1801: "ACHIEVEMENT_1801",

  // 날씨 (WEATHER_1900-1999)
  WEATHER_1901: "WEATHER_1901",
  WEATHER_1902: "WEATHER_1902",

  // 메모 (MEMO_2000-2099)
  MEMO_2001: "MEMO_2001",
  MEMO_2002: "MEMO_2002",
  MEMO_2003: "MEMO_2003",
  MEMO_2004: "MEMO_2004",

  // 친구 초대 (INVITE_2100-2199)
  /** 초대 코드를 찾을 수 없어요 */
  INVITE_2101: "INVITE_2101",
  /** 초대 링크가 바뀌었어요 */
  INVITE_2102: "INVITE_2102",
  /** 내 초대 코드는 쓸 수 없어요 */
  INVITE_2103: "INVITE_2103",
  /** 이미 초대를 수락했어요 */
  INVITE_2104: "INVITE_2104",
  /** 지금은 친구 초대를 쓸 수 없어요 */
  INVITE_2105: "INVITE_2105",
  /** 친구 자리가 꽉 차서 친구를 맺을 수 없어요 */
  INVITE_2106: "INVITE_2106",

  // 사용자 차단 (BLOCK_2200-2249)
  /** 자기 자신은 차단할 수 없습니다 */
  BLOCK_2201: "BLOCK_2201",
  /** 차단할 사용자를 찾을 수 없습니다 */
  BLOCK_2202: "BLOCK_2202",
  /** 차단한 사용자입니다 */
  BLOCK_2203: "BLOCK_2203",
  /** 차단 관계라 이 사용자와 상호작용할 수 없습니다 */
  BLOCK_2204: "BLOCK_2204",

  // 사용자 신고 (REPORT_2250-2299)
  /** 자기 자신은 신고할 수 없습니다 */
  REPORT_2251: "REPORT_2251",
  /** 신고할 사용자를 찾을 수 없습니다 */
  REPORT_2252: "REPORT_2252",
  /** 신고 대상이 올바르지 않습니다 */
  REPORT_2253: "REPORT_2253",
  /** 오늘 신고할 수 있는 횟수를 모두 사용했습니다 */
  REPORT_2254: "REPORT_2254",
  /** 처리할 신고를 찾을 수 없습니다 (운영자 API) */
  REPORT_2255: "REPORT_2255",

  // 캘린더 가져오기 (TODO_IMPORT_2300-2349)
  /** 이미 진행 중인 가져오기가 있습니다 */
  TODO_IMPORT_2301: "TODO_IMPORT_2301",
  /** 가져올 기간이 요금제 한도를 넘습니다 */
  TODO_IMPORT_2302: "TODO_IMPORT_2302",
  /** 대상 카테고리를 쓸 수 없습니다 */
  TODO_IMPORT_2303: "TODO_IMPORT_2303",
  /** 가져오기를 찾을 수 없습니다 */
  TODO_IMPORT_2304: "TODO_IMPORT_2304",
  /** 지금 상태에서는 할 수 없는 요청입니다 */
  TODO_IMPORT_2305: "TODO_IMPORT_2305",
  /** 기간이나 일정이 올바르지 않습니다 */
  TODO_IMPORT_2306: "TODO_IMPORT_2306",
  /** 같은 Idempotency-Key로 다른 가져오기를 보냈습니다 */
  TODO_IMPORT_2307: "TODO_IMPORT_2307",
  /** 되돌릴 수 있는 기간이 지났습니다 */
  TODO_IMPORT_2308: "TODO_IMPORT_2308",
  /** 가져올 수 있는 일정 수를 넘었습니다 */
  TODO_IMPORT_2309: "TODO_IMPORT_2309",
} as const;

export type ErrorCodeType = (typeof ErrorCode)[keyof typeof ErrorCode];

/** 콕 답장·감사를 쓸 수 없는 404다. 없거나 내 것이 아닌 콕과 서버 설정으로 꺼진 기능이라 다시 시도해도 같다. */
export const NUDGE_UNAVAILABLE_ERROR_CODES = [ErrorCode.NUDGE_1105, ErrorCode.NUDGE_1111] as const;

export const Errors: Record<ErrorCodeType, ErrorDefinition> = {
  // 시스템/공통 (SYS_0001-0099)
  [ErrorCode.SYS_0001]: {
    code: "SYS_0001",
    message: "서버 내부 오류가 발생했습니다.",
    description: "예상치 못한 서버 오류입니다. 관리자에게 문의하세요.",
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  [ErrorCode.SYS_0002]: {
    code: "SYS_0002",
    message: "잘못된 파라미터입니다.",
    description: "요청 파라미터가 유효하지 않습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.SYS_0003]: {
    code: "SYS_0003",
    message: "데이터가 다른 사용자에 의해 수정되었습니다. 다시 시도해주세요.",
    description: "낙관적 잠금 충돌이 발생했습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.SYS_0004]: {
    code: "SYS_0004",
    message: "동시 수정으로 인한 충돌이 발생했습니다. 다시 시도해주세요.",
    description: "동시성 충돌이 발생했습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.SYS_0005]: {
    code: "SYS_0005",
    message: "요청이 많아 잠시 처리하지 못했습니다. 잠시 후 다시 시도해주세요.",
    description:
      "DB 연결·풀 대기·쿼리 시간 초과로 요청을 처리하지 못했습니다. 잠시 후 다시 시도합니다.",
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },

  // 인증/JWT (AUTH_0100-0199)
  [ErrorCode.AUTH_0101]: {
    code: "AUTH_0101",
    message: "유효하지 않은 토큰입니다.",
    description: "JWT 토큰이 유효하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.AUTH_0102]: {
    code: "AUTH_0102",
    message: "토큰이 만료되었습니다.",
    description: "JWT 액세스 토큰이 만료되었습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.AUTH_0103]: {
    code: "AUTH_0103",
    message: "잘못된 형식의 토큰입니다.",
    description: "JWT 토큰 형식이 올바르지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.AUTH_0104]: {
    code: "AUTH_0104",
    message: "유효하지 않은 리프레시 토큰입니다.",
    description: "리프레시 토큰 검증에 실패했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.AUTH_0105]: {
    code: "AUTH_0105",
    message: "리프레시 토큰이 만료되었습니다. 다시 로그인해주세요.",
    description: "리프레시 토큰이 만료되어 재로그인이 필요합니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.AUTH_0106]: {
    code: "AUTH_0106",
    message: "폐기된 토큰입니다. 다시 로그인해주세요.",
    description: "해당 토큰은 이미 폐기되었습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.AUTH_0107]: {
    code: "AUTH_0107",
    message: "인증이 필요합니다.",
    description: "해당 리소스에 접근하려면 인증이 필요합니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.AUTH_0108]: {
    code: "AUTH_0108",
    message: "접근 권한이 없습니다.",
    description: "해당 리소스에 대한 접근 권한이 없습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },

  // 소셜 로그인 공통 (SOCIAL_0200-0299)
  [ErrorCode.SOCIAL_0201]: {
    code: "SOCIAL_0201",
    message: "소셜 로그인에 실패했습니다.",
    description: "소셜 인증 과정에서 오류가 발생했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.SOCIAL_0202]: {
    code: "SOCIAL_0202",
    message: "소셜 인증 토큰이 유효하지 않습니다.",
    description: "소셜 서비스에서 제공한 토큰이 유효하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.SOCIAL_0203]: {
    code: "SOCIAL_0203",
    message: "소셜 인증 토큰이 만료되었습니다.",
    description: "소셜 서비스 토큰이 만료되어 재인증이 필요합니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.SOCIAL_0204]: {
    code: "SOCIAL_0204",
    message: "소셜 서비스 연결에 문제가 발생했습니다.",
    description: "소셜 서비스 API 호출 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  [ErrorCode.SOCIAL_0205]: {
    code: "SOCIAL_0205",
    message: "소셜 계정에서 이메일 정보를 가져올 수 없습니다.",
    description: "소셜 계정에 이메일이 등록되어 있지 않거나 접근 권한이 없습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.SOCIAL_0206]: {
    code: "SOCIAL_0206",
    message: "연동된 소셜 계정이 없습니다.",
    description: "해당 소셜 계정과 연동된 계정이 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },

  // 카카오 (KAKAO_0300-0349)
  [ErrorCode.KAKAO_0301]: {
    code: "KAKAO_0301",
    message: "카카오 로그인에 실패했습니다.",
    description: "카카오 인증 과정에서 오류가 발생했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.KAKAO_0302]: {
    code: "KAKAO_0302",
    message: "카카오 인증 코드가 유효하지 않습니다.",
    description: "카카오 OAuth 인증 코드가 만료되었거나 유효하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.KAKAO_0303]: {
    code: "KAKAO_0303",
    message: "카카오 토큰 요청에 실패했습니다.",
    description: "카카오 토큰 API 호출 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.KAKAO_0304]: {
    code: "KAKAO_0304",
    message: "카카오 토큰 검증에 실패했습니다.",
    description: "카카오에서 제공한 토큰 검증에 실패했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.KAKAO_0305]: {
    code: "KAKAO_0305",
    message: "카카오 사용자 정보를 가져오는데 실패했습니다.",
    description: "카카오 사용자 정보 API 호출 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  [ErrorCode.KAKAO_0306]: {
    code: "KAKAO_0306",
    message: "이미 다른 계정에 연동된 카카오 계정입니다.",
    description: "해당 카카오 계정은 다른 사용자 계정에 이미 연동되어 있습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.KAKAO_0307]: {
    code: "KAKAO_0307",
    message: "카카오 계정 연동 해제에 실패했습니다.",
    description: "카카오 연동 해제 API 호출 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  [ErrorCode.KAKAO_0308]: {
    code: "KAKAO_0308",
    message: "카카오 ID 토큰 검증에 실패했습니다.",
    description: "카카오에서 제공한 ID 토큰 검증에 실패했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },

  // 애플 (APPLE_0350-0399)
  [ErrorCode.APPLE_0351]: {
    code: "APPLE_0351",
    message: "애플 로그인에 실패했습니다.",
    description: "애플 인증 과정에서 오류가 발생했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.APPLE_0352]: {
    code: "APPLE_0352",
    message: "애플 ID 토큰이 유효하지 않습니다.",
    description: "애플에서 제공한 ID 토큰 검증에 실패했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.APPLE_0353]: {
    code: "APPLE_0353",
    message: "애플 인증 코드가 유효하지 않습니다.",
    description: "애플 OAuth 인증 코드가 만료되었거나 유효하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.APPLE_0354]: {
    code: "APPLE_0354",
    message: "애플 토큰 검증에 실패했습니다.",
    description: "애플 토큰 서명 검증에 실패했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.APPLE_0355]: {
    code: "APPLE_0355",
    message: "이미 다른 계정에 연동된 애플 계정입니다.",
    description: "해당 애플 계정은 다른 사용자 계정에 이미 연동되어 있습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.APPLE_0356]: {
    code: "APPLE_0356",
    message: "애플 계정 연동 해제에 실패했습니다.",
    description: "애플 연동 해제 처리 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  [ErrorCode.APPLE_0357]: {
    code: "APPLE_0357",
    message: "애플 로그아웃 처리에 실패했습니다.",
    description: "애플 토큰 폐기 API 호출 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },

  // 구글 (GOOGLE_0400-0449)
  [ErrorCode.GOOGLE_0401]: {
    code: "GOOGLE_0401",
    message: "구글 로그인에 실패했습니다.",
    description: "구글 인증 과정에서 오류가 발생했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.GOOGLE_0402]: {
    code: "GOOGLE_0402",
    message: "구글 인증 토큰이 유효하지 않습니다.",
    description: "구글에서 제공한 토큰이 유효하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.GOOGLE_0403]: {
    code: "GOOGLE_0403",
    message: "구글 토큰 검증에 실패했습니다.",
    description: "구글 토큰 검증 API 호출 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.GOOGLE_0404]: {
    code: "GOOGLE_0404",
    message: "구글 계정에서 이메일 정보를 가져올 수 없습니다.",
    description: "구글 계정에 이메일이 등록되어 있지 않거나 접근 권한이 없습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.GOOGLE_0405]: {
    code: "GOOGLE_0405",
    message: "이미 다른 계정에 연동된 구글 계정입니다.",
    description: "해당 구글 계정은 다른 사용자 계정에 이미 연동되어 있습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.GOOGLE_0406]: {
    code: "GOOGLE_0406",
    message: "구글 계정 연동 해제에 실패했습니다.",
    description: "구글 연동 해제 처리 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },

  // 네이버 (NAVER_0450-0499)
  [ErrorCode.NAVER_0451]: {
    code: "NAVER_0451",
    message: "네이버 로그인에 실패했습니다.",
    description: "네이버 인증 과정에서 오류가 발생했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.NAVER_0452]: {
    code: "NAVER_0452",
    message: "네이버 인증 토큰이 유효하지 않습니다.",
    description: "네이버에서 제공한 토큰이 유효하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.NAVER_0453]: {
    code: "NAVER_0453",
    message: "네이버 토큰 검증에 실패했습니다.",
    description: "네이버 토큰 검증 과정에서 오류가 발생했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.NAVER_0454]: {
    code: "NAVER_0454",
    message: "네이버 사용자 정보를 가져오는데 실패했습니다.",
    description: "네이버 사용자 정보 API 호출 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  [ErrorCode.NAVER_0455]: {
    code: "NAVER_0455",
    message: "이미 다른 계정에 연동된 네이버 계정입니다.",
    description: "해당 네이버 계정은 다른 사용자 계정에 이미 연동되어 있습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.NAVER_0456]: {
    code: "NAVER_0456",
    message: "네이버 계정 연동 해제에 실패했습니다.",
    description: "네이버 연동 해제 API 호출 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },

  // 이메일 인증 (EMAIL_0500-0549)
  [ErrorCode.EMAIL_0501]: {
    code: "EMAIL_0501",
    message: "이미 등록된 이메일입니다.",
    description: "해당 이메일 주소는 이미 다른 계정에서 사용 중입니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.EMAIL_0502]: {
    code: "EMAIL_0502",
    message: "등록되지 않은 이메일입니다.",
    description: "해당 이메일로 등록된 계정이 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.EMAIL_0503]: {
    code: "EMAIL_0503",
    message: "이메일 인증이 완료되지 않았습니다.",
    description: "이메일 인증을 완료해야 해당 기능을 사용할 수 있습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.EMAIL_0504]: {
    code: "EMAIL_0504",
    message: "인증 코드가 올바르지 않습니다.",
    description: "입력한 이메일 인증 코드가 일치하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.EMAIL_0505]: {
    code: "EMAIL_0505",
    message: "인증 코드가 만료되었습니다.",
    description: "이메일 인증 코드의 유효 시간이 지났습니다. 새 코드를 요청하세요.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.EMAIL_0506]: {
    code: "EMAIL_0506",
    message: "이메일 발송에 실패했습니다.",
    description: "이메일 발송 서비스 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  [ErrorCode.EMAIL_0507]: {
    code: "EMAIL_0507",
    message: "비밀번호가 올바르지 않습니다.",
    description: "입력한 비밀번호가 계정 비밀번호와 일치하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.EMAIL_0508]: {
    code: "EMAIL_0508",
    message: "비밀번호가 일치하지 않습니다.",
    description: "비밀번호 확인 값이 입력한 비밀번호와 일치하지 않습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // 사용자/계정 (USER_0600-0699)
  [ErrorCode.USER_0601]: {
    code: "USER_0601",
    message: "사용자를 찾을 수 없습니다.",
    description: "해당 ID의 사용자가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.USER_0602]: {
    code: "USER_0602",
    message: "이메일 또는 비밀번호가 올바르지 않습니다.",
    description: "로그인 자격 증명이 유효하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.USER_0603]: {
    code: "USER_0603",
    message: "연결된 계정을 찾을 수 없습니다.",
    description: "해당 소셜 계정과 연결된 사용자 계정이 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.USER_0604]: {
    code: "USER_0604",
    message: "이미 가입된 계정입니다.",
    description: "해당 정보로 이미 가입된 계정이 존재합니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.USER_0605]: {
    code: "USER_0605",
    message: "정지된 계정입니다. 고객센터에 문의해주세요.",
    description: "관리자에 의해 계정이 정지되었습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.USER_0606]: {
    code: "USER_0606",
    message: "탈퇴한 계정입니다.",
    description: "해당 계정은 이미 탈퇴 처리되었습니다.",
    httpStatus: HttpStatus.GONE,
  },
  [ErrorCode.USER_0607]: {
    code: "USER_0607",
    message: "계정이 잠겼습니다. 잠시 후 다시 시도해주세요.",
    description: "잘못된 로그인 시도가 너무 많아 계정이 일시적으로 잠겼습니다.",
    httpStatus: HttpStatus.LOCKED,
  },
  [ErrorCode.USER_0608]: {
    code: "USER_0608",
    message: "이메일 인증이 완료되지 않았습니다. 이메일을 확인해주세요.",
    description: "계정 활성화를 위해 이메일 인증이 필요합니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.USER_0609]: {
    code: "USER_0609",
    message: "로그인 시도 횟수를 초과했습니다. 잠시 후 다시 시도해주세요.",
    description: "보안을 위해 로그인 시도가 일시적으로 제한되었습니다.",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.USER_0610]: {
    code: "USER_0610",
    message: "마지막 로그인 수단은 해제할 수 없습니다.",
    description: "최소 하나의 로그인 수단이 유지되어야 합니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.USER_0611]: {
    code: "USER_0611",
    message: "사용자 태그 생성에 실패했습니다.",
    description: "최대 시도 횟수 초과로 고유 태그 생성에 실패했습니다.",
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  [ErrorCode.USER_0612]: {
    code: "USER_0612",
    message: "회원 탈퇴를 위해 비밀번호를 입력해주세요.",
    description: "이메일 계정의 회원 탈퇴 시 비밀번호 확인이 필요합니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.USER_0613]: {
    code: "USER_0613",
    message: "소셜 로그인 계정은 비밀번호를 변경할 수 없습니다.",
    description:
      "비밀번호 변경은 이메일 가입 계정만 가능합니다. 소셜 계정 해제 후 비밀번호를 설정해주세요.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.USER_0614]: {
    code: "USER_0614",
    message: "이미 비밀번호가 설정된 계정입니다.",
    description: "이메일 가입 계정이 이미 존재합니다. 비밀번호 변경을 이용해주세요.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.USER_0615]: {
    code: "USER_0615",
    message: "탈퇴한 계정이 복구되었습니다.",
    description: "유예 기간(30일) 내 재로그인으로 계정이 자동 복구되었습니다.",
    httpStatus: HttpStatus.OK,
  },
  [ErrorCode.USER_0616]: {
    code: "USER_0616",
    message: "심사용 계정은 이 작업을 할 수 없습니다.",
    description: "앱 심사용 계정은 비밀번호 변경·설정과 회원 탈퇴를 막아 심사 로그인을 지킵니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },

  // 세션 (SESSION_0700-0749)
  [ErrorCode.SESSION_0701]: {
    code: "SESSION_0701",
    message: "세션을 찾을 수 없습니다.",
    description: "해당 세션 ID가 존재하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.SESSION_0702]: {
    code: "SESSION_0702",
    message: "세션이 만료되었습니다. 다시 로그인해주세요.",
    description: "세션 유효 기간이 지났습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.SESSION_0703]: {
    code: "SESSION_0703",
    message: "세션이 종료되었습니다. 다시 로그인해주세요.",
    description: "해당 세션이 명시적으로 종료되었습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.SESSION_0704]: {
    code: "SESSION_0704",
    message: "보안상의 이유로 모든 세션이 종료되었습니다. 다시 로그인해주세요.",
    description: "토큰 재사용이 감지되어 그 토큰 묶음(tokenFamily)의 세션을 무효화했습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },

  // 인증 코드 (VERIFY_0750-0799)
  [ErrorCode.VERIFY_0751]: {
    code: "VERIFY_0751",
    message: "인증 코드가 올바르지 않습니다.",
    description: "입력한 인증 코드가 일치하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.VERIFY_0752]: {
    code: "VERIFY_0752",
    message: "인증 코드가 만료되었습니다.",
    description: "인증 코드의 유효 시간이 지났습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.VERIFY_0753]: {
    code: "VERIFY_0753",
    message: "인증 코드는 1분 뒤에 다시 보낼 수 있습니다.",
    description: "인증 코드 재발송 제한 시간이 아직 지나지 않았습니다.",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.VERIFY_0754]: {
    code: "VERIFY_0754",
    message: "인증 시도 횟수를 초과했습니다. 새 인증 코드를 요청해주세요.",
    description: "최대 인증 시도 횟수를 초과했습니다.",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },

  // Todo (TODO_0800-0849)
  [ErrorCode.TODO_0801]: {
    code: "TODO_0801",
    message: "Todo를 찾을 수 없습니다.",
    description: "해당 ID의 Todo가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.TODO_0810]: {
    code: "TODO_0810",
    message: "이동할 위치의 할 일을 찾을 수 없습니다.",
    description: "순서 변경 시 기준이 되는 할 일이 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.TODO_0811]: {
    code: "TODO_0811",
    message: "카테고리의 활성 할 일이 최대 한도에 도달했습니다.",
    description:
      "카테고리당 활성(미완료) 할 일 수가 최대 한도를 초과했습니다. 할 일을 완료하거나 다른 카테고리로 이동해주세요.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.TODO_0812]: {
    code: "TODO_0812",
    message: "반복 할 일 생성 한도를 초과했습니다.",
    description: "한 번에 생성할 수 있는 반복 할 일은 최대 100개입니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.TODO_0813]: {
    code: "TODO_0813",
    message: "반복 할 일을 생성하면 카테고리의 할 일 한도를 초과합니다.",
    description:
      "반복 할 일 생성 시 카테고리의 활성(미완료) 할 일 수가 최대 한도를 초과합니다. 할 일을 완료하거나 다른 카테고리로 이동해주세요.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.TODO_0821]: {
    code: "TODO_0821",
    message: "하위 항목이 최대 한도에 도달했습니다.",
    description: "투두당 하위 항목은 최대 20개까지 추가할 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.TODO_0822]: {
    code: "TODO_0822",
    message: "하위 항목을 찾을 수 없습니다.",
    description: "해당 ID의 하위 항목이 존재하지 않거나 해당 투두에 속하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.TODO_0831]: {
    code: "TODO_0831",
    message: "댓글을 찾을 수 없습니다.",
    description: "해당 댓글이 존재하지 않거나 현재 사용자가 접근할 수 없습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.TODO_0832]: {
    code: "TODO_0832",
    message: "댓글을 변경할 권한이 없습니다.",
    description: "댓글 작성자만 댓글을 수정하거나 삭제할 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.TODO_0833]: {
    code: "TODO_0833",
    message: "삭제된 댓글에는 이 작업을 할 수 없습니다.",
    description: "삭제된 댓글은 수정하거나 답글 또는 좋아요를 추가할 수 없습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.TODO_0841]: {
    code: "TODO_0841",
    message: "반복 할 일을 찾을 수 없습니다.",
    description: "해당 ID의 반복 할 일이 존재하지 않거나 현재 사용자의 것이 아닙니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.TODO_0842]: {
    code: "TODO_0842",
    message: `반복 할 일은 최대 ${TODO_SERIES_LIMITS.MAX_ACTIVE_PER_USER}개까지 만들 수 있습니다.`,
    description: "진행 중인 반복 할 일 수가 시스템 상한에 도달했습니다. 등급과 상관없이 같습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.TODO_0843]: {
    code: "TODO_0843",
    message: "선택한 반복에 맞는 날짜가 없습니다.",
    description: "시작일과 반복 설정으로 만들 수 있는 회차가 하나도 없습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.TODO_0844]: {
    code: "TODO_0844",
    message: "반복 할 일이 아니라서 범위를 고를 수 없습니다.",
    description: "반복 회차가 아닌 할 일에 수정·삭제 범위를 지정했습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.TODO_0845]: {
    code: "TODO_0845",
    message: "반복 설정이 올바르지 않습니다.",
    description: "요일·날짜·간격·종료 조합이 반복 규칙에 맞지 않습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.TODO_0846]: {
    code: "TODO_0846",
    message: "이미 끝난 반복입니다.",
    description: "더 만들 회차가 없는 반복 할 일은 끝내거나 이어서 수정할 수 없습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.TODO_0847]: {
    code: "TODO_0847",
    message: "같은 요청 ID로 다른 할 일을 보냈습니다.",
    description:
      "requestId는 일괄 만들기 한 번을 가리킵니다. 내용이 달라졌으면 새 requestId로 보냅니다. 이 요청은 할 일을 만들지 않았습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.TODO_0848]: {
    code: "TODO_0848",
    message: "만들 수 없는 할 일이 있어 하나도 만들지 않았습니다.",
    description:
      "일괄 만들기는 모두 만들거나 하나도 만들지 않습니다. details.index가 막힌 줄의 위치(0부터), details.code가 그 줄의 오류 코드입니다.",
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },

  // Todo 카테고리 (TODO_CATEGORY_0850-0899)
  [ErrorCode.TODO_CATEGORY_0851]: {
    code: "TODO_CATEGORY_0851",
    message: "카테고리를 찾을 수 없습니다.",
    description: "해당 ID의 카테고리가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.TODO_CATEGORY_0852]: {
    code: "TODO_CATEGORY_0852",
    message: "다른 사용자의 카테고리입니다.",
    description: "해당 카테고리에 대한 접근 권한이 없습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.TODO_CATEGORY_0853]: {
    code: "TODO_CATEGORY_0853",
    message: "동일한 이름의 카테고리가 이미 존재합니다.",
    description: "같은 이름의 카테고리를 중복으로 생성할 수 없습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.TODO_CATEGORY_0854]: {
    code: "TODO_CATEGORY_0854",
    message: "최소 1개의 카테고리가 필요합니다.",
    description: "마지막 카테고리는 삭제할 수 없습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.TODO_CATEGORY_0855]: {
    code: "TODO_CATEGORY_0855",
    message: "카테고리에 할 일이 있습니다. 다른 카테고리로 이동해주세요.",
    description: "할 일이 있는 카테고리는 바로 삭제할 수 없습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.TODO_CATEGORY_0856]: {
    code: "TODO_CATEGORY_0856",
    message: "이동할 카테고리를 지정해주세요.",
    description: "카테고리 삭제 시 할 일을 이동할 카테고리 ID가 필요합니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.TODO_CATEGORY_0857]: {
    code: "TODO_CATEGORY_0857",
    message: "카테고리 개수가 최대 한도에 도달했습니다.",
    description: `카테고리는 무료 ${PLAN_CATALOG.TODO_CATEGORY.free}개, 프리미엄 ${PLAN_CATALOG.TODO_CATEGORY.premium}개까지 만들 수 있습니다. 이 요청은 횟수를 차감하지 않았고(details.charged=false) details.featureQuota에 현재 한도와 개수가 있습니다.`,
    httpStatus: HttpStatus.FORBIDDEN,
  },

  // 친구/팔로우 (FOLLOW_0900-0999)
  [ErrorCode.FOLLOW_0901]: {
    code: "FOLLOW_0901",
    message: "이미 친구 요청을 보냈습니다.",
    description: "해당 사용자에게 이미 친구 요청을 보낸 상태입니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.FOLLOW_0902]: {
    code: "FOLLOW_0902",
    message: "이미 친구 관계입니다.",
    description: "해당 사용자와 이미 친구 관계입니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.FOLLOW_0903]: {
    code: "FOLLOW_0903",
    message: "친구 요청을 찾을 수 없습니다.",
    description: "해당 친구 요청이 존재하지 않거나 이미 처리되었습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.FOLLOW_0904]: {
    code: "FOLLOW_0904",
    message: "자기 자신에게 친구 요청을 보낼 수 없습니다.",
    description: "자기 자신을 친구로 추가할 수 없습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.FOLLOW_0905]: {
    code: "FOLLOW_0905",
    message: "해당 사용자를 찾을 수 없습니다.",
    description: "친구 요청 대상 사용자가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.FOLLOW_0906]: {
    code: "FOLLOW_0906",
    message: "친구가 아닌 사용자의 투두를 볼 수 없습니다.",
    description: "서로 친구 관계인 경우에만 투두를 조회할 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.FOLLOW_0907]: {
    code: "FOLLOW_0907",
    message: "친구 관계가 아닙니다.",
    description: "해당 사용자와 친구 관계가 아닙니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.FOLLOW_0908]: {
    code: "FOLLOW_0908",
    message: "이미 상대방이 친구 요청을 보냈습니다.",
    description: "상대방의 친구 요청을 수락하거나 거절해주세요.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.FOLLOW_0909]: {
    code: "FOLLOW_0909",
    message: "친구 수가 최대 한도에 도달했습니다.",
    description: `친구는 무료 ${PLAN_CATALOG.FRIEND.free}명(초대 보상 자리 포함)까지, 프리미엄은 무제한입니다. details.current·limit(출시 앱)과 details.featureQuota에 현재 한도가 있고 차감은 없습니다(details.charged=false).`,
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.FOLLOW_0910]: {
    code: "FOLLOW_0910",
    message: "이동할 위치의 친구를 찾을 수 없습니다.",
    description: "순서 변경 시 기준이 되는 팔로우 관계가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.FOLLOW_0911]: {
    code: "FOLLOW_0911",
    message: "검색어가 유효하지 않습니다.",
    description: "검색어가 비어 있거나 정규화 후 유효하지 않습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.FOLLOW_0912]: {
    code: "FOLLOW_0912",
    message: "유효하지 않은 검색 커서입니다.",
    description: "페이지네이션 커서가 손상되었거나 형식이 올바르지 않습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // 알림/푸시 (NOTIFICATION_1000-1099)
  [ErrorCode.NOTIFICATION_1001]: {
    code: "NOTIFICATION_1001",
    message: "유효하지 않은 푸시 토큰입니다.",
    description: "푸시 토큰 형식이 올바르지 않습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.NOTIFICATION_1002]: {
    code: "NOTIFICATION_1002",
    message: "등록된 푸시 토큰이 없습니다.",
    description: "해당 사용자에게 등록된 푸시 토큰이 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.NOTIFICATION_1003]: {
    code: "NOTIFICATION_1003",
    message: "푸시 발송에 실패했습니다.",
    description: "푸시 알림 전송 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  [ErrorCode.NOTIFICATION_1004]: {
    code: "NOTIFICATION_1004",
    message: "알림을 찾을 수 없습니다.",
    description: "해당 ID의 알림이 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.NOTIFICATION_1005]: {
    code: "NOTIFICATION_1005",
    message: "알림에 대한 접근 권한이 없습니다.",
    description: "해당 알림은 다른 사용자의 알림입니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.NOTIFICATION_1006]: {
    code: "NOTIFICATION_1006",
    message: "푸시를 받을 수 없는 기기입니다.",
    description: "deviceId가 ios_ 또는 android_로 시작하지 않아 기기 플랫폼을 알 수 없습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.NOTIFICATION_1007]: {
    code: "NOTIFICATION_1007",
    message: "이미 완료한 할 일입니다.",
    description: "완료한 할 일은 리마인드 알림을 다시 예약하지 않습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },

  // 콕 찌르기 (NUDGE_1100-1199)
  [ErrorCode.NUDGE_1101]: {
    code: "NUDGE_1101",
    message: "오늘 콕 찌르기를 다 썼습니다.",
    description: `콕 찌르기는 무료 하루 ${PLAN_CATALOG.NUDGE.free}회, 프리미엄은 무제한이고 요청 X-Timezone 자정에 다시 채워집니다. 이 요청은 횟수를 차감하지 않았고(details.charged=false) details.featureQuota에 현재 한도가 있습니다.`,
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.NUDGE_1102]: {
    code: "NUDGE_1102",
    message: "쿨다운 기간입니다. 24시간 뒤에 다시 시도해주세요.",
    description: "같은 할일에 대해 24시간 내 재콕 찌르기는 불가합니다.",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.NUDGE_1103]: {
    code: "NUDGE_1103",
    message: "친구 관계가 아닙니다.",
    description: "콕 찌르기는 친구에게만 보낼 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.NUDGE_1104]: {
    code: "NUDGE_1104",
    message: "자신에게 콕 찌를 수 없습니다.",
    description: "자기 자신에게는 콕 찌를 수 없습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.NUDGE_1105]: {
    code: "NUDGE_1105",
    message: "Nudge를 찾을 수 없습니다.",
    description: "해당 ID의 Nudge가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.NUDGE_1106]: {
    code: "NUDGE_1106",
    message: "오늘의 할 일에만 콕 찌를 수 있습니다.",
    description: "콕 찌르기는 오늘 날짜에 해당하고 아직 끝내지 않은 할 일에만 가능합니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.NUDGE_1107]: {
    code: "NUDGE_1107",
    message: "친구가 이미 오늘 할일을 만들었습니다.",
    description: "리마인드 콕 찌르기는 친구에게 오늘 할일이 없을 때만 가능합니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.NUDGE_1108]: {
    code: "NUDGE_1108",
    message: "리마인드 쿨다운 기간입니다. 1시간 뒤에 다시 시도해주세요.",
    description: "같은 친구에게 1시간 이내 리마인드 콕 찌르기를 다시 보낼 수 없습니다.",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.NUDGE_1109]: {
    code: "NUDGE_1109",
    message: "지금은 이 콕에 답장할 수 없습니다.",
    description: "친구 관계 또는 공개 할 일 상태가 변경되었습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.NUDGE_1110]: {
    code: "NUDGE_1110",
    message: "할 일을 완료한 뒤 감사를 전해주세요.",
    description: "아직 완료하지 않은 할 일에는 감사를 전할 수 없습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.NUDGE_1111]: {
    code: "NUDGE_1111",
    message: "지금은 콕 답장과 감사를 사용할 수 없습니다.",
    description:
      "서버 설정으로 콕 답장·감사 기능이 꺼져 있습니다. 앱은 답장·감사 진입점과 보낸 콕 목록을 숨깁니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },

  // 응원 (CHEER_1200-1299)
  [ErrorCode.CHEER_1201]: {
    code: "CHEER_1201",
    message: "오늘 응원을 다 썼습니다.",
    description: `응원은 무료 하루 ${PLAN_CATALOG.CHEER.free}회, 프리미엄은 무제한이고 요청 X-Timezone 자정에 다시 채워집니다. 이 요청은 횟수를 차감하지 않았고(details.charged=false) details.featureQuota에 현재 한도가 있습니다.`,
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.CHEER_1202]: {
    code: "CHEER_1202",
    message: "쿨다운 기간입니다. 24시간 뒤에 다시 시도해주세요.",
    description: "같은 친구에게 24시간 내 재응원은 불가합니다.",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.CHEER_1203]: {
    code: "CHEER_1203",
    message: "친구 관계가 아닙니다.",
    description: "응원은 친구에게만 보낼 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.CHEER_1204]: {
    code: "CHEER_1204",
    message: "자신에게 응원할 수 없습니다.",
    description: "자기 자신에게는 응원을 보낼 수 없습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.CHEER_1205]: {
    code: "CHEER_1205",
    message: "Cheer를 찾을 수 없습니다.",
    description: "해당 ID의 Cheer가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },

  // AI 서비스 (AI_1300-1399)
  [ErrorCode.AI_1301]: {
    code: "AI_1301",
    message: "지금은 AI 기능을 쓸 수 없습니다.",
    description:
      "동의한 범위의 AI 업체가 모두 일시 장애·결제·인증 문제로 응답하지 못했거나 설정되지 않았습니다. 잠시 후 다시 시도해 주세요. 사용자 요청이면 횟수를 차감하지 않았습니다(details.charged=false).",
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  [ErrorCode.AI_1302]: {
    code: "AI_1302",
    message: "입력한 내용으로 할 일을 만들지 못했습니다.",
    description:
      "AI 결과가 안전 정책으로 막혔거나, 길이 제한으로 잘렸거나, 형식이 맞지 않았습니다. 내용을 바꿔 다시 시도해 주세요. 사용자 요청이면 횟수를 차감하지 않았습니다(details.charged=false).",
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  [ErrorCode.AI_1303]: {
    code: "AI_1303",
    message: "이번 달 AI 할 일 만들기를 다 썼습니다.",
    description: `AI 할 일 만들기는 무료 월 ${PLAN_CATALOG.AI_PARSE.free}회, 프리미엄은 넉넉하게(월 ${PLAN_CATALOG.AI_PARSE.fairUse.premium.toLocaleString("ko-KR")}회까지) 쓸 수 있습니다. KST 매월 1일 00:00에 다시 채워지며, 이 응답은 횟수를 차감하지 않았습니다.`,
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.AI_1304]: {
    code: "AI_1304",
    message: "리포트를 찾을 수 없습니다.",
    description: "요청한 AI 리포트가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.AI_1305]: {
    code: "AI_1305",
    message: "제안을 찾을 수 없습니다.",
    description: "요청한 AI 제안이 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.AI_1306]: {
    code: "AI_1306",
    message: "이미 처리된 제안입니다.",
    description: "해당 제안은 이미 수락 또는 거절되었습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.AI_1307]: {
    code: "AI_1307",
    message: "만료된 제안입니다.",
    description: "해당 제안의 유효기간이 지났습니다.",
    httpStatus: HttpStatus.GONE,
  },
  [ErrorCode.AI_1308]: {
    code: "AI_1308",
    message: "AI 리포트는 프리미엄 기능입니다.",
    description: "AI 리포트 조회는 프리미엄 구독 사용자만 이용할 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.AI_1309]: {
    code: "AI_1309",
    message: "AI 제안은 프리미엄 기능입니다.",
    description: "AI 반복 제안 기능은 프리미엄 구독 사용자만 이용할 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.AI_1310]: {
    code: "AI_1310",
    message: "지금 AI 요청이 너무 많습니다.",
    description:
      "AI 업체의 요청 한도에 걸렸습니다. 잠시 후 다시 시도해 주세요. 사용자 요청이면 횟수를 차감하지 않았습니다(details.charged=false).",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.AI_1311]: {
    code: "AI_1311",
    message: "AI 기능을 쓰려면 AI 데이터 처리 동의가 필요합니다.",
    description:
      "1.13.0 이상 앱에서 지원하는 안내 버전의 AI 데이터 처리에 동의하지 않은 사용자의 AI 요청입니다. 앱은 이 코드를 받으면 동의 시트를 보여 줍니다. 1.13.0 미만 앱의 요청에는 반환하지 않습니다. 동의한 안내 버전이 허용한 업체에만 글자를 보냅니다(2026-10-26: Google Gemini, 2026-11-04: Anthropic Claude·Google Gemini·OpenAI).",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.AI_1312]: {
    code: "AI_1312",
    message: "녹음이 한 번에 정리할 수 있는 길이를 넘었습니다.",
    description: `말로 메모하기 한 번에 보낼 수 있는 글자 수는 무료 ${PLAN_CATALOG.VOICE_NOTE.perUse.maxCharacters.free.toLocaleString("ko-KR")}자, 프리미엄 ${PLAN_CATALOG.VOICE_NOTE.perUse.maxCharacters.premium.toLocaleString("ko-KR")}자입니다. 이 요청은 횟수를 차감하지 않았고(details.charged=false) details에 보낸 글자 수(characterCount)·현재 등급의 상한(maxCharacters)·현재 한도(featureQuota)가 있습니다.`,
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  [ErrorCode.AI_1313]: {
    code: "AI_1313",
    message: "이번 달 말로 메모하기를 다 썼습니다.",
    description: `말로 메모하기는 무료 월 ${PLAN_CATALOG.VOICE_NOTE.free}회, 프리미엄은 넉넉하게(월 ${PLAN_CATALOG.VOICE_NOTE.fairUse.premium}회까지) 쓸 수 있고 KST 매월 1일 00:00에 다시 채워집니다. 이 요청은 횟수를 차감하지 않았고(details.charged=false) details.featureQuota에 현재 한도가 있습니다.`,
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.AI_1314]: {
    code: "AI_1314",
    message: "같은 요청을 아직 처리하고 있습니다.",
    description:
      "같은 Idempotency-Key 요청이 아직 처리 중입니다. 이 요청은 횟수를 차감하지 않았고(details.charged=false) details.featureQuota에 현재 한도가 있습니다. 잠시 뒤 같은 키로 다시 보내면 처리 결과를 받습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.AI_1315]: {
    code: "AI_1315",
    message: "저장할 계획이 올바르지 않습니다.",
    description:
      "계획을 저장하지 않았습니다. details.reason이 CATEGORY_NOT_OWNED면 내 카테고리가 아닌 카테고리(details.categoryIds)가 들어 있는 것입니다.",
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  [ErrorCode.AI_1316]: {
    code: "AI_1316",
    message: "Idempotency-Key 헤더가 필요합니다.",
    description: `사용자 행동 한 번마다 ${IDEMPOTENCY_KEY_MAX_LENGTH}자 이하의 인쇄 가능한 ASCII 키를 만들어 Idempotency-Key 헤더로 보내고, 재시도할 때 같은 키를 다시 보냅니다. 이 요청은 처리하지 않았고 횟수를 차감하지 않았습니다.`,
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.AI_1318]: {
    code: "AI_1318",
    message: "같은 Idempotency-Key로 다른 요청을 보냈습니다.",
    description:
      "Idempotency-Key는 사용자 행동 한 번을 가리킵니다. 내용이 달라졌으면 새 키로 보냅니다. 이 요청은 처리하지 않았고 횟수를 차감하지 않았습니다(details.charged=false).",
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },

  // 관리자 (ADMIN_1400-1499)
  [ErrorCode.ADMIN_1401]: {
    code: "ADMIN_1401",
    message: "관리자 권한이 필요합니다.",
    description: "해당 작업은 관리자만 수행할 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.ADMIN_1402]: {
    code: "ADMIN_1402",
    message: "알림 대상 사용자가 없습니다.",
    description: "주어진 조건에 해당하는 사용자가 없습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.ADMIN_1403]: {
    code: "ADMIN_1403",
    message: "유효하지 않은 필터 조건입니다.",
    description: "알림 대상 필터 조건이 올바르지 않습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.ADMIN_1404]: {
    code: "ADMIN_1404",
    message: "브로드캐스트 캠페인을 찾을 수 없습니다.",
    description: "요청한 ID의 브로드캐스트 캠페인이 없습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.ADMIN_1405]: {
    code: "ADMIN_1405",
    message: "같은 요청 ID로 다른 브로드캐스트가 이미 접수되었습니다.",
    description:
      "요청 ID는 브로드캐스트 하나에만 쓸 수 있습니다. 내용을 바꿔 다시 보내려면 새 요청 ID를 쓰세요.",
    httpStatus: HttpStatus.CONFLICT,
  },

  // 문의 (INQUIRY_1500-1599)
  [ErrorCode.INQUIRY_1501]: {
    code: "INQUIRY_1501",
    message: "문의 이메일 발송에 실패했습니다.",
    description: "문의 이메일 발송 서비스 오류가 발생했습니다.",
    httpStatus: HttpStatus.BAD_GATEWAY,
  },

  // 구독 (SUBSCRIPTION_1600-1699)
  [ErrorCode.SUBSCRIPTION_1601]: {
    code: "SUBSCRIPTION_1601",
    message: "Webhook 서명 검증에 실패했습니다.",
    description: "RevenueCat Webhook 요청의 인증 헤더가 유효하지 않습니다.",
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  [ErrorCode.SUBSCRIPTION_1602]: {
    code: "SUBSCRIPTION_1602",
    message: "구독 사용자를 찾을 수 없습니다.",
    description: "Webhook의 app_user_id에 해당하는 사용자가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.SUBSCRIPTION_1603]: {
    code: "SUBSCRIPTION_1603",
    message: "지원하지 않는 Webhook 이벤트 타입입니다.",
    description: "처리할 수 없는 RevenueCat 이벤트 타입입니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.SUBSCRIPTION_1604]: {
    code: "SUBSCRIPTION_1604",
    message: "Webhook 처리에 실패했습니다.",
    description: "RevenueCat Webhook 이벤트 처리 중 오류가 발생했습니다.",
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  [ErrorCode.SUBSCRIPTION_1605]: {
    code: "SUBSCRIPTION_1605",
    message: "Webhook Lock 경합이 발생했습니다.",
    description: "동일 사용자에 대한 Webhook이 동시에 처리 중입니다. 잠시 후 재시도됩니다.",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },

  // 설정 (PREFERENCE_1700-1799)
  [ErrorCode.PREFERENCE_1701]: {
    code: "PREFERENCE_1701",
    message: "리마인드 알림은 프리미엄 기능입니다.",
    description: "아침/저녁 리마인드 알림 설정은 프리미엄 구독 사용자만 변경할 수 있습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.PREFERENCE_1702]: {
    code: "PREFERENCE_1702",
    message: "리마인더 시간 범위가 올바르지 않습니다.",
    description:
      "오전 리마인더는 0:00-11:30, 오후 리마인더는 12:00-23:30만 설정할 수 있습니다. 분은 0 또는 30만 허용됩니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  // 주간 달성 (ACHIEVEMENT_1800-1899)
  [ErrorCode.ACHIEVEMENT_1801]: {
    code: "ACHIEVEMENT_1801",
    message: "해당 주차의 달성 기록을 찾을 수 없습니다.",
    description: "요청한 연도/주차에 해당하는 주간 달성 기록이 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },

  // 날씨 (WEATHER_1900-1999)
  [ErrorCode.WEATHER_1901]: {
    code: "WEATHER_1901",
    message: "날씨 정보를 가져올 수 없습니다.",
    description:
      "날씨 공급자 호출에 실패했고 보여 줄 이전 데이터도 없습니다. 잠시 후 다시 시도해주세요.",
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  [ErrorCode.WEATHER_1902]: {
    code: "WEATHER_1902",
    message: "위치 정보가 등록되지 않았습니다.",
    description: "날씨 알림을 받으려면 먼저 위치를 등록해주세요.",
    httpStatus: HttpStatus.NOT_FOUND,
  },

  // 메모 (MEMO_2000-2099)
  [ErrorCode.MEMO_2001]: {
    code: "MEMO_2001",
    message: "메모를 찾을 수 없습니다.",
    description: "해당 ID의 메모가 존재하지 않거나 접근 권한이 없습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.MEMO_2002]: {
    code: "MEMO_2002",
    message: "이동할 위치의 메모를 찾을 수 없습니다.",
    description: "순서 변경 시 기준이 되는 메모가 존재하지 않습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.MEMO_2003]: {
    code: "MEMO_2003",
    message: "메모 개수가 최대 한도에 도달했습니다.",
    description: "사용자당 최대 메모 개수를 초과했습니다. 기존 메모를 정리해주세요.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.MEMO_2004]: {
    code: "MEMO_2004",
    message: "같은 Idempotency-Key로 다른 메모를 보냈습니다.",
    description:
      "Idempotency-Key는 메모 저장 한 번을 가리킵니다. 내용이 달라졌으면 새 키로 보냅니다. 이 요청은 메모를 만들지 않았습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },

  // 친구 초대 (INVITE_2100-2199)
  [ErrorCode.INVITE_2101]: {
    code: "INVITE_2101",
    message: "초대 코드를 찾을 수 없습니다. 코드를 다시 확인해 주세요.",
    description: "형식은 맞지만 발급된 적 없는 초대 코드입니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.INVITE_2102]: {
    code: "INVITE_2102",
    message: "초대 링크가 변경되었습니다. 친구에게 새 링크를 받아 주세요.",
    description:
      "초대한 사람이 링크를 새로 만들어 폐기된 초대 코드입니다. 폐기된 코드는 다시 발급되지 않습니다.",
    httpStatus: HttpStatus.GONE,
  },
  [ErrorCode.INVITE_2103]: {
    code: "INVITE_2103",
    message: "내 초대 코드는 사용할 수 없습니다.",
    description: "초대한 사람과 초대받은 사람이 같은 사용자입니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.INVITE_2104]: {
    code: "INVITE_2104",
    message: "이미 다른 초대를 수락했습니다.",
    description: "초대받은 사람은 한 번만 초대를 수락할 수 있습니다(inviteeId UNIQUE).",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.INVITE_2105]: {
    code: "INVITE_2105",
    message: "지금은 친구 초대를 사용할 수 없습니다.",
    description: "INVITE_ENABLED 플래그가 꺼져 있어 초대 쓰기 기능을 막았습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.INVITE_2106]: {
    code: "INVITE_2106",
    message: "친구 수 한도에 도달해 친구를 맺을 수 없습니다.",
    description:
      "초대한 사람과 초대받은 사람 모두 친구 수 한도에 도달해 친구 요청도 보낼 수 없습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },

  // 사용자 차단 (BLOCK_2200-2249)
  [ErrorCode.BLOCK_2201]: {
    code: "BLOCK_2201",
    message: "자기 자신은 차단할 수 없습니다.",
    description: "차단하는 사용자와 차단 대상이 같습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.BLOCK_2202]: {
    code: "BLOCK_2202",
    message: "차단할 사용자를 찾을 수 없습니다.",
    description: "차단 대상 사용자가 없거나 탈퇴했습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.BLOCK_2203]: {
    code: "BLOCK_2203",
    message: "차단한 사용자입니다. 차단을 해제한 뒤 다시 시도해주세요.",
    description:
      "요청한 사용자가 대상을 차단한 상태입니다. 차단을 해제해야 친구 요청을 보낼 수 있습니다. 차단당한 쪽에는 이 코드를 보내지 않습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.BLOCK_2204]: {
    code: "BLOCK_2204",
    message: "이 사용자와는 상호작용할 수 없습니다.",
    description:
      "두 사용자 중 한 명이 다른 사람을 차단해 답글·좋아요 같은 상호작용을 막았습니다. 누가 차단했는지는 알리지 않습니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },

  // 사용자 신고 (REPORT_2250-2299)
  [ErrorCode.REPORT_2251]: {
    code: "REPORT_2251",
    message: "자기 자신은 신고할 수 없습니다.",
    description: "신고한 사용자와 신고 대상 사용자가 같습니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.REPORT_2252]: {
    code: "REPORT_2252",
    message: "신고할 사용자를 찾을 수 없습니다.",
    description: "신고 대상 사용자가 없거나 탈퇴했습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.REPORT_2253]: {
    code: "REPORT_2253",
    message: "신고 대상이 올바르지 않습니다.",
    description:
      "신고 대상 종류와 콘텐츠 ID 형식이 맞지 않습니다. 할 일·콕·응원은 양의 정수, 댓글은 CUID, 프로필은 ID 없이 보냅니다.",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.REPORT_2254]: {
    code: "REPORT_2254",
    message: "오늘 신고할 수 있는 횟수를 모두 사용했습니다. 급한 신고는 고객센터로 문의해주세요.",
    description: "최근 24시간 동안 접수한 신고 수가 한도에 도달했습니다.",
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  [ErrorCode.REPORT_2255]: {
    code: "REPORT_2255",
    message: "신고를 찾을 수 없습니다.",
    description: "운영자가 처리하려는 신고 ID가 없습니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },

  // 캘린더 가져오기 (TODO_IMPORT_2300-2349)
  [ErrorCode.TODO_IMPORT_2301]: {
    code: "TODO_IMPORT_2301",
    message: "이미 진행 중인 캘린더 가져오기가 있습니다.",
    description:
      "사용자마다 처리 중인 가져오기는 하나입니다. details.importId로 진행 화면을 열거나, 업로드 중이면 취소한 뒤 다시 시작합니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.TODO_IMPORT_2302]: {
    code: "TODO_IMPORT_2302",
    message: "이 기간은 지금 요금제로 가져올 수 없습니다.",
    description:
      "가져올 기간의 마지막 날이 오늘부터 요금제 한도 안이어야 합니다. details.featureQuota.limit이 지금 가져올 수 있는 날 수입니다.",
    httpStatus: HttpStatus.FORBIDDEN,
  },
  [ErrorCode.TODO_IMPORT_2303]: {
    code: "TODO_IMPORT_2303",
    message: "가져올 카테고리를 쓸 수 없습니다.",
    description:
      "새 카테고리 이름이 이미 있거나 카테고리가 없습니다. details.targets에 대상마다 이유가 있습니다. 카테고리 자리가 모자라면 막지 않고 가까운 날짜부터 남는 만큼만 만듭니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.TODO_IMPORT_2304]: {
    code: "TODO_IMPORT_2304",
    message: "캘린더 가져오기를 찾을 수 없습니다.",
    description: "가져오기 id가 없거나 다른 사용자의 것입니다.",
    httpStatus: HttpStatus.NOT_FOUND,
  },
  [ErrorCode.TODO_IMPORT_2305]: {
    code: "TODO_IMPORT_2305",
    message: "지금 상태에서는 할 수 없는 요청입니다.",
    description:
      "가져오기 상태(details.status)가 이 요청을 받을 수 없습니다. 최신 상태를 다시 읽습니다.",
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.TODO_IMPORT_2306]: {
    code: "TODO_IMPORT_2306",
    message: "가져올 기간이나 일정이 올바르지 않습니다.",
    description:
      "기간이 오늘 이전에 시작하거나, 일정이 기간 밖이거나, 시작할 때 알리지 않은 캘린더의 일정입니다(details.reason).",
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  [ErrorCode.TODO_IMPORT_2307]: {
    code: "TODO_IMPORT_2307",
    message: "같은 Idempotency-Key로 다른 가져오기를 보냈습니다.",
    description:
      "Idempotency-Key는 가져오기 시작 한 번을 가리킵니다. 고른 캘린더·기간·카테고리가 달라졌으면 새 키로 보냅니다.",
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  [ErrorCode.TODO_IMPORT_2308]: {
    code: "TODO_IMPORT_2308",
    message: "되돌릴 수 있는 기간이 지났습니다.",
    description: `가져오기를 마친 뒤 ${TODO_IMPORT_LIMITS.UNDO_WINDOW_DAYS}일 안에만 되돌릴 수 있습니다(details.undoableUntil).`,
    httpStatus: HttpStatus.CONFLICT,
  },
  [ErrorCode.TODO_IMPORT_2309]: {
    code: "TODO_IMPORT_2309",
    message: "가져올 수 있는 일정 수를 넘었습니다.",
    description: `가져오기 한 번에 일정은 최대 ${TODO_IMPORT_LIMITS.MAX_ITEMS_PER_IMPORT}개입니다. 기간이나 캘린더를 줄여 다시 시작합니다.`,
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
};
