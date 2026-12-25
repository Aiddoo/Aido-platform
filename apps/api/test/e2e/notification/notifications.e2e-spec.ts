import { randomUUID } from "node:crypto";

import {
  marketingPushOptOutResponseSchema,
  notificationInboxResponseSchema,
  notificationListResponseSchema,
  pushDeviceResponseSchema,
  unregisterPushDeviceByTokenResponseSchema,
} from "@aido/api/contracts/notification/v1";
import { ErrorCode } from "@aido/api/errors";
import { eq } from "drizzle-orm";
import { countBy } from "es-toolkit";
import request from "supertest";

import { UpcomingRenewalNotifierPort } from "#api/modules/billing/subscriptions/application/ports/upcoming-renewal-notifier.port";
import { UpcomingRenewalNotice } from "#api/modules/billing/subscriptions/domain/upcoming-renewal-notice.entity";
import { SendBillingIssueNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/send-billing-issue-notification.use-case";
import { MarketingPushOptOutTokenPort } from "#api/modules/notification/push-dispatches/application/ports/marketing-push-opt-out-token.port";
import { createBillingIssueNotificationMessage } from "#api/modules/notification/shared/application/messages/system-notification.messages";
import { requireRecord } from "#api/platform/database/database-error.util";
import {
  notification,
  pushDevice,
  pushToken,
  userConsent,
} from "#api/platform/database/schema/index";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantFromDate } from "#api/shared/domain/time/instant";
import {
  createE2eApp,
  destroyE2eApp,
  type E2eTestContext,
} from "#test/e2e/helpers/e2e-app-factory";

describe("알림 E2E", () => {
  let testContext: E2eTestContext;

  beforeAll(async () => {
    testContext = await createE2eApp();
  }, 60_000);

  afterAll(async () => {
    await destroyE2eApp(testContext);
  });

  beforeEach(async () => {
    await testContext.reset();
  });

  const password = "Test1234!";

  async function seedNotifications(userId: string): Promise<void> {
    const client = testContext.testDatabase.getClient();
    const notifications = [];

    // SOCIAL 타입 알림 5개
    for (let i = 0; i < 5; i++) {
      notifications.push({
        userId,
        type: "FOLLOW_NEW" as const,
        title: `소셜 알림 ${i + 1}`,
        body: `소셜 알림 본문 ${i + 1}`,
        isRead: i < 2, // 2개는 읽음, 3개는 안읽음
      });
    }

    // NOTICE 타입 알림 3개
    for (let i = 0; i < 3; i++) {
      notifications.push({
        userId,
        type: "SYSTEM_NOTICE" as const,
        title: `공지 알림 ${i + 1}`,
        body: `공지 알림 본문 ${i + 1}`,
        isRead: false,
      });
    }

    // TODO 타입 알림 17개 (페이지네이션 테스트용)
    for (let i = 0; i < 17; i++) {
      notifications.push({
        userId,
        type: "TODO_REMINDER" as const,
        title: `할일 알림 ${i + 1}`,
        body: `할일 알림 본문 ${i + 1}`,
        isRead: false,
      });
    }

    // MORNING_REMINDER 알림: 할일 있는 사용자용 (치환된 title)
    notifications.push({
      userId,
      type: "MORNING_REMINDER" as const,
      title: "오늘 할일 3개",
      body: "미루면 저녁의 내가 울어",
      isRead: false,
    });

    // MORNING_REMINDER 알림: 할일 없는 사용자용
    notifications.push({
      userId,
      type: "MORNING_REMINDER" as const,
      title: "할일이 하나도 없다",
      body: "한가한 거 맞아? 뭐라도 적어봐",
      isRead: false,
    });

    await client.insert(notification).values(notifications);
  }

  describe("푸시 토큰 관리", () => {
    describe("POST /notifications/token - 푸시 토큰 등록", () => {
      it("유효한 Expo 토큰을 등록한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-token1@test.com",
          password,
        );

        // When
        const response = await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            token: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
            deviceId: "ios_test-device-001",
          })
          .expect(201);

        // Then
        expect(response.body.success).toBe(true);
        expect(response.body.data.registered).toBe(true);
      });

      it("동일한 deviceId로 토큰을 등록 후 갱신한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-token2@test.com",
          password,
        );

        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            token: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
            deviceId: "ios_test-device-001",
          })
          .expect(201);

        // When
        const response = await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            token: "ExponentPushToken[yyyyyyyyyyyyyyyyyyyyyy]",
            deviceId: "ios_test-device-001",
          })
          .expect(201);

        // Then
        expect(response.body.success).toBe(true);
        expect(response.body.data.registered).toBe(true);
      });

      it("Accept-Language: en 헤더로 등록하면 UserPreference.locale이 en으로 저장된다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-locale-en@test.com",
          password,
        );

        // When
        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("Accept-Language", "en-US,en;q=0.9")
          .send({
            token: "ExponentPushToken[locale-en-xxxxxxxxxxxx]",
            deviceId: "ios_test-device-locale-en",
          })
          .expect(201);

        // Then
        const client = testContext.testDatabase.getClient();
        const preference = await client.query.userPreference.findFirst({
          where: { userId: user.userId },
        });
        expect(preference?.locale).toBe("en");
      });

      it("Accept-Language 미전송(1.3.x 구버전)은 저장된 locale을 덮어쓰지 않는다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-locale-none@test.com",
          password,
        );
        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("Accept-Language", "en")
          .send({
            token: "ExponentPushToken[locale-none-xxxxxxxxxx]",
            deviceId: "ios_test-device-locale-none",
          })
          .expect(201);

        // When
        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            token: "ExponentPushToken[locale-none-old-device]",
            deviceId: "ios_test-device-locale-none-old",
          })
          .expect(201);

        // Then
        const client = testContext.testDatabase.getClient();
        const preference = await client.query.userPreference.findFirst({
          where: { userId: user.userId },
        });
        expect(preference?.locale).toBe("en");
      });

      it("미지원 언어(ja)는 앱 버전을 보내지 않아도 앱과 같이 en으로 저장한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-locale-ja-current@test.com",
          password,
        );

        // When
        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("Accept-Language", "ja-JP")
          .send({
            token: "ExponentPushToken[locale-ja-current-xxxx]",
            deviceId: "ios_test-device-locale-ja-current",
          })
          .expect(201);

        // Then
        const client = testContext.testDatabase.getClient();
        const preference = await client.query.userPreference.findFirst({
          where: { userId: user.userId },
        });
        expect(preference?.locale).toBe("en");
      });

      it("언어 변경 후 재등록하면 locale이 갱신된다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-locale-switch@test.com",
          password,
        );
        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("Accept-Language", "en")
          .send({
            token: "ExponentPushToken[locale-switch-xxxxxxxx]",
            deviceId: "ios_test-device-locale-switch",
          })
          .expect(201);

        // When
        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("Accept-Language", "ko")
          .send({
            token: "ExponentPushToken[locale-switch-xxxxxxxx]",
            deviceId: "ios_test-device-locale-switch",
          })
          .expect(201);

        // Then
        const client = testContext.testDatabase.getClient();
        const preference = await client.query.userPreference.findFirst({
          where: { userId: user.userId },
        });
        expect(preference?.locale).toBe("ko");
      });

      it("유효하지 않은 토큰 형식은 400 에러 반환", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-token3@test.com",
          password,
        );

        // When
        const response = await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            token: "invalid-token-format",
            deviceId: "ios_test-device-002",
          })
          .expect(400);

        // Then
        expect(response.body.success).toBe(false);
      });

      it("인증 없이 요청 시 401 에러 반환", async () => {
        // When
        const response = await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .send({
            token: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
          });

        // Then
        expect(response.status).toBe(401);
      });
    });

    describe("PUT /notifications/push-devices/:deviceId - 푸시 기기 보고", () => {
      it("허용 권한과 토큰을 보고하면 계약 응답을 돌려주고 토큰을 플랫폼과 함께 저장한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "push-device-1@test.com",
          password,
        );

        // When
        const response = await request(testContext.app.getHttpServer())
          .put("/v1/notifications/push-devices/android_e2e-1")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("X-App-Version", "1.14.2")
          .send({
            permission: { status: "GRANTED", canAskAgain: false },
            token: "ExponentPushToken[push-device-e2e-1]",
            payloadVersion: 2,
          })
          .expect(200);

        // Then
        expect(pushDeviceResponseSchema.parse(response.body.data)).toMatchObject({
          deviceId: "android_e2e-1",
          platform: "ANDROID",
          hasActiveToken: true,
        });
        const [row] = await testContext.testDatabase
          .getClient()
          .select()
          .from(pushToken)
          .where(eq(pushToken.userId, user.userId));
        expect(row).toMatchObject({ platform: "ANDROID", payloadVersion: 2, appVersion: "1.14.2" });
      });

      it("권한을 거절하면 토큰을 지우고 권한 상태만 남긴다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "push-device-2@test.com",
          password,
        );
        const report = (body: object) =>
          request(testContext.app.getHttpServer())
            .put("/v1/notifications/push-devices/ios_e2e-2")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .send(body);
        await report({
          permission: { status: "GRANTED", canAskAgain: false },
          token: "ExponentPushToken[push-device-e2e-2]",
          payloadVersion: 2,
        }).expect(200);

        // When
        const response = await report({
          permission: { status: "DENIED", canAskAgain: false },
          token: null,
          payloadVersion: 2,
        }).expect(200);

        // Then
        expect(response.body.data).toMatchObject({ hasActiveToken: false, platform: "IOS" });
        expect(
          await testContext.testDatabase
            .getClient()
            .$count(pushToken, eq(pushToken.userId, user.userId)),
        ).toBe(0);
        const [device] = await testContext.testDatabase
          .getClient()
          .select()
          .from(pushDevice)
          .where(eq(pushDevice.userId, user.userId));
        expect(device).toMatchObject({ permissionStatus: "DENIED", permissionCanAskAgain: false });
      });

      it("기존 등록 기기는 1.15.0 앱의 보고 형태 그대로 와도 토큰을 잃지 않는다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "push-device-keep@test.com",
          password,
        );
        const token = "ExponentPushToken[push-device-keep]";
        const report = (reportedToken: string | null) =>
          request(testContext.app.getHttpServer())
            .put("/v1/notifications/push-devices/ios_e2e-keep")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .set("X-App-Version", "1.15.0")
            .set("X-App-Build", "150")
            .set("X-Device-Type", "IOS")
            .set("X-Timezone", "Asia/Seoul")
            .set("Accept-Language", "ko")
            .send({
              permission: { status: "GRANTED", canAskAgain: false },
              token: reportedToken,
              payloadVersion: 2,
            });
        await report(token).expect(200);

        // When
        // 토큰 발급이 시간 초과로 실패해 null로 보고한 뒤 같은 토큰으로 두 번 다시 보고한다
        const failed = await report(null).expect(200);
        await report(token).expect(200);
        await report(token).expect(200);

        // Then
        expect(pushDeviceResponseSchema.parse(failed.body.data)).toMatchObject({
          hasActiveToken: true,
          permission: { status: "GRANTED", canAskAgain: false },
        });
        const rows = await testContext.testDatabase
          .getClient()
          .select()
          .from(pushToken)
          .where(eq(pushToken.userId, user.userId));
        expect(rows).toEqual([
          expect.objectContaining({
            deviceId: "ios_e2e-keep",
            token,
            isActive: true,
            appVersion: "1.15.0",
          }),
        ]);
      });

      it("deviceId 접두어로 플랫폼을 알 수 없으면 400 NOTIFICATION_1006을 돌려준다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "push-device-3@test.com",
          password,
        );

        // When
        const response = await request(testContext.app.getHttpServer())
          .put("/v1/notifications/push-devices/web_e2e-3")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            permission: { status: "NOT_DETERMINED", canAskAgain: true },
            token: null,
            payloadVersion: 2,
          })
          .expect(400);

        // Then
        expect(response.body.error.code).toBe(ErrorCode.NOTIFICATION_1006);
      });
    });

    describe("POST /notifications/push-devices/unregister - 세션이 끝난 기기의 공개 해제", () => {
      const phoneToken = "ExponentPushToken[unregister-phone]";
      const tabletToken = "ExponentPushToken[unregister-tablet]";

      async function registerTwoDevices(email: string) {
        const user = await testContext.helpers.createVerifiedUser(email, password);
        for (const [deviceId, token] of [
          ["ios_unregister-phone", phoneToken],
          ["android_unregister-tablet", tabletToken],
        ] as const) {
          await request(testContext.app.getHttpServer())
            .put(`/v1/notifications/push-devices/${deviceId}`)
            .set("Authorization", `Bearer ${user.accessToken}`)
            .send({
              permission: { status: "GRANTED", canAskAgain: false },
              token,
              payloadVersion: 2,
            })
            .expect(200);
        }
        return user;
      }

      async function deviceIdsOf(userId: string) {
        const client = testContext.testDatabase.getClient();
        const tokens = await client
          .select({ deviceId: pushToken.deviceId })
          .from(pushToken)
          .where(eq(pushToken.userId, userId));
        const devices = await client
          .select({ deviceId: pushDevice.deviceId })
          .from(pushDevice)
          .where(eq(pushDevice.userId, userId));
        return {
          tokens: tokens.map((row) => row.deviceId).toSorted(),
          devices: devices.map((row) => row.deviceId).toSorted(),
        };
      }

      it("로그인 없이 기기 ID와 그 기기의 토큰이 맞으면 그 기기만 해제한다", async () => {
        // Given
        const user = await registerTwoDevices("push-unregister-1@test.com");

        // When
        const response = await request(testContext.app.getHttpServer())
          .post("/v1/notifications/push-devices/unregister")
          .send({ deviceId: "ios_unregister-phone", token: phoneToken })
          .expect(200);

        // Then
        expect(unregisterPushDeviceByTokenResponseSchema.parse(response.body.data)).toEqual({
          unregistered: true,
        });
        expect(await deviceIdsOf(user.userId)).toEqual({
          tokens: ["android_unregister-tablet"],
          devices: ["android_unregister-tablet"],
        });
      });

      it.each([
        ["다른 기기의 토큰", "ios_unregister-phone", tabletToken],
        ["모르는 기기", "ios_unregister-unknown", phoneToken],
      ])("%s면 같은 200을 주고 아무것도 지우지 않는다", async (_case, deviceId, token) => {
        // Given
        const user = await registerTwoDevices(`push-unregister-${deviceId}@test.com`);

        // When
        const response = await request(testContext.app.getHttpServer())
          .post("/v1/notifications/push-devices/unregister")
          .send({ deviceId, token })
          .expect(200);

        // Then
        expect(response.body.data).toEqual({ unregistered: true });
        expect(await deviceIdsOf(user.userId)).toEqual({
          tokens: ["android_unregister-tablet", "ios_unregister-phone"],
          devices: ["android_unregister-tablet", "ios_unregister-phone"],
        });
      });

      it("토큰 형식이 Expo 토큰이 아니면 400 SYS_0002를 돌려준다", async () => {
        // When
        const response = await request(testContext.app.getHttpServer())
          .post("/v1/notifications/push-devices/unregister")
          .send({ deviceId: "ios_unregister-phone", token: "not-a-token" })
          .expect(400);

        // Then
        expect(response.body.error.code).toBe(ErrorCode.SYS_0002);
      });
    });

    describe("1.14.1 이하 앱 호환", () => {
      it("deviceId 없이 등록해도 X-Device-Type 헤더로 플랫폼을 정해 201을 돌려준다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "push-legacy-1@test.com",
          password,
        );

        // When
        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("X-Device-Type", "ANDROID")
          .send({ token: "ExponentPushToken[push-legacy-e2e-1]" })
          .expect(201);

        // Then
        const [row] = await testContext.testDatabase
          .getClient()
          .select()
          .from(pushToken)
          .where(eq(pushToken.userId, user.userId));
        expect(row).toMatchObject({ deviceId: "default", platform: "ANDROID" });
      });

      it("토큰 해제는 기기 권한 기록도 함께 지운다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "push-legacy-2@test.com",
          password,
        );
        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({ token: "ExponentPushToken[push-legacy-e2e-2]", deviceId: "ios_legacy-2" })
          .expect(201);

        // When
        await request(testContext.app.getHttpServer())
          .delete("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .query({ deviceId: "ios_legacy-2" })
          .expect(200);

        // Then
        expect(
          await testContext.testDatabase
            .getClient()
            .$count(pushDevice, eq(pushDevice.userId, user.userId)),
        ).toBe(0);
        expect(
          await testContext.testDatabase
            .getClient()
            .$count(pushToken, eq(pushToken.userId, user.userId)),
        ).toBe(0);
      });
    });

    describe("DELETE /notifications/token - 푸시 토큰 해제", () => {
      it("특정 deviceId의 토큰을 해제한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser("notif-del1@test.com", password);

        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            token: "ExponentPushToken[deletetest1111111111]",
            deviceId: "ios_delete-test-device",
          })
          .expect(201);

        // When
        const response = await request(testContext.app.getHttpServer())
          .delete("/v1/notifications/token")
          .query({ deviceId: "ios_delete-test-device" })
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);

        // Then
        expect(response.body.success).toBe(true);
        expect(response.body.data.registered).toBe(false);
      });

      it("100자를 넘는 deviceId는 400 SYS_0002를 반환한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-del-invalid@test.com",
          password,
        );

        // When
        const response = await request(testContext.app.getHttpServer())
          .delete("/v1/notifications/token")
          .query({ deviceId: "d".repeat(101) })
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(400);

        // Then
        expect(response.body.error.code).toBe(ErrorCode.SYS_0002);
      });

      it("모든 토큰을 해제한다 (deviceId 미지정)", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser("notif-del2@test.com", password);

        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            token: "ExponentPushToken[multidevice111111111]",
            deviceId: "ios_multi-device-1",
          })
          .expect(201);

        await request(testContext.app.getHttpServer())
          .post("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .send({
            token: "ExponentPushToken[multidevice222222222]",
            deviceId: "ios_multi-device-2",
          })
          .expect(201);

        // When
        const response = await request(testContext.app.getHttpServer())
          .delete("/v1/notifications/token")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);

        // Then
        expect(response.body.success).toBe(true);
        expect(response.body.data.registered).toBe(false);
      });
    });
  });

  describe("알림 조회", () => {
    describe("GET /notifications - 알림 목록 조회", () => {
      it("알림 목록을 조회한다 (빈 목록)", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser("notif-list1@test.com", password);

        // When
        const response = await request(testContext.app.getHttpServer())
          .get("/v1/notifications")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);

        // Then
        expect(response.body.success).toBe(true);
        expect(response.body.data.notifications).toBeInstanceOf(Array);
        expect(response.body.data.unreadCount).toBeDefined();
        expect(response.body.data.hasMore).toBe(false);
      });

      it("limit 파라미터로 조회 개수를 제한한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser("notif-list2@test.com", password);

        // When
        const response = await request(testContext.app.getHttpServer())
          .get("/v1/notifications")
          .query({ limit: 5 })
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);

        // Then
        expect(response.body.success).toBe(true);
        expect(response.body.data.notifications).toBeInstanceOf(Array);
      });

      it("unreadOnly=true로 읽지 않은 알림만 조회한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser("notif-list3@test.com", password);

        // When
        const response = await request(testContext.app.getHttpServer())
          .get("/v1/notifications")
          .query({ unreadOnly: true })
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);

        // Then
        expect(response.body.success).toBe(true);
        expect(response.body.data.notifications).toBeInstanceOf(Array);
      });

      it("인증 없이 요청 시 401 에러 반환", async () => {
        // When
        const response = await request(testContext.app.getHttpServer()).get("/v1/notifications");

        // Then
        expect(response.status).toBe(401);
      });

      describe("카테고리 필터링", () => {
        it("category=ALL이면 모든 알림을 반환해야 한다", async () => {
          // Given
          const user = await testContext.helpers.createVerifiedUser(
            "notif-cat-all@test.com",
            password,
          );

          // When
          const response = await request(testContext.app.getHttpServer())
            .get("/v1/notifications?category=ALL")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .expect(200);

          // Then
          expect(response.body.success).toBe(true);
          expect(response.body.data).toHaveProperty("notifications");
          expect(response.body.data).toHaveProperty("hasMore");
        });

        it("category 미지정이면 기본값 ALL로 동작해야 한다", async () => {
          // Given
          const user = await testContext.helpers.createVerifiedUser(
            "notif-cat-default@test.com",
            password,
          );

          // When
          const response = await request(testContext.app.getHttpServer())
            .get("/v1/notifications")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .expect(200);

          // Then
          expect(response.body.success).toBe(true);
          expect(response.body.data).toHaveProperty("notifications");
        });

        it("유효하지 않은 category이면 400을 반환해야 한다", async () => {
          // Given
          const user = await testContext.helpers.createVerifiedUser(
            "notif-cat-invalid@test.com",
            password,
          );

          // When
          const response = await request(testContext.app.getHttpServer())
            .get("/v1/notifications?category=INVALID")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .expect(400);

          // Then
          expect(response.body.success).toBe(false);
        });

        it("category=SOCIAL이면 소셜 알림만 반환해야 한다", async () => {
          // Given
          const user = await testContext.helpers.createVerifiedUser(
            "notif-cat-social@test.com",
            password,
          );

          // When
          const response = await request(testContext.app.getHttpServer())
            .get("/v1/notifications?category=SOCIAL")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .expect(200);

          // Then
          expect(response.body.success).toBe(true);
          const notifications = response.body.data.notifications;
          const socialTypes = [
            "FOLLOW_NEW",
            "FOLLOW_ACCEPTED",
            "NUDGE_RECEIVED",
            "CHEER_RECEIVED",
            "FRIEND_COMPLETED",
          ];
          for (const notification of notifications) {
            expect(socialTypes).toContain(notification.type);
          }
        });

        it("category=NOTICE이면 공지 알림만 반환해야 한다", async () => {
          // Given
          const user = await testContext.helpers.createVerifiedUser(
            "notif-cat-notice@test.com",
            password,
          );

          // When
          const response = await request(testContext.app.getHttpServer())
            .get("/v1/notifications?category=NOTICE")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .expect(200);

          // Then
          expect(response.body.success).toBe(true);
          const notifications = response.body.data.notifications;
          const noticeTypes = [
            "SYSTEM_NOTICE",
            "ADMIN_BROADCAST",
            "ADMIN_TARGETED",
            "WEEKLY_ACHIEVEMENT",
            "WEEKLY_REPORT",
          ];
          for (const notification of notifications) {
            expect(noticeTypes).toContain(notification.type);
          }
        });

        it("category=TODO이면 할일 알림만 반환해야 한다", async () => {
          // Given
          const user = await testContext.helpers.createVerifiedUser(
            "notif-cat-todo@test.com",
            password,
          );

          // When
          const response = await request(testContext.app.getHttpServer())
            .get("/v1/notifications?category=TODO")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .expect(200);

          // Then
          expect(response.body.success).toBe(true);
          const notifications = response.body.data.notifications;
          const todoTypes = [
            "TODO_REMINDER",
            "TODO_SHARED",
            "DAILY_COMPLETE",
            "MORNING_REMINDER",
            "EVENING_REMINDER",
          ];
          for (const notification of notifications) {
            expect(todoTypes).toContain(notification.type);
          }
        });

        it("category와 unreadOnly를 함께 사용할 수 있어야 한다", async () => {
          // Given
          const user = await testContext.helpers.createVerifiedUser(
            "notif-cat-combo@test.com",
            password,
          );

          // When
          const response = await request(testContext.app.getHttpServer())
            .get("/v1/notifications?category=SOCIAL&unreadOnly=true")
            .set("Authorization", `Bearer ${user.accessToken}`)
            .expect(200);

          // Then
          expect(response.body.success).toBe(true);
        });
      });
    });

    describe("GET /notifications/unread-count - 읽지 않은 알림 수 조회", () => {
      it("읽지 않은 알림 수를 조회한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-unread@test.com",
          password,
        );

        // When
        const response = await request(testContext.app.getHttpServer())
          .get("/v1/notifications/unread-count")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);

        // Then
        expect(response.body.success).toBe(true);
        expect(typeof response.body.data.unreadCount).toBe("number");
        expect(response.body.data.unreadCount).toBeGreaterThanOrEqual(0);
      });
    });
  });

  describe("시드 데이터 기반 알림 조회", () => {
    const allTypes = { FOLLOW_NEW: 5, SYSTEM_NOTICE: 3, TODO_REMINDER: 17, MORNING_REMINDER: 2 };

    it.each([
      { query: {}, expected: allTypes },
      { query: { category: "ALL" }, expected: allTypes },
      { query: { category: "SOCIAL" }, expected: { FOLLOW_NEW: 5 } },
      { query: { category: "NOTICE" }, expected: { SYSTEM_NOTICE: 3 } },
      { query: { category: "TODO" }, expected: { TODO_REMINDER: 17, MORNING_REMINDER: 2 } },
      { query: { unreadOnly: true }, expected: { ...allTypes, FOLLOW_NEW: 3 } },
      { query: { category: "SOCIAL", unreadOnly: true }, expected: { FOLLOW_NEW: 3 } },
    ])("$query 조회는 종류마다 $expected 만큼 준다", async ({ query, expected }) => {
      // Given
      const user = await testContext.helpers.createVerifiedUser("notif-table@test.com", password);
      await seedNotifications(user.userId);

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/notifications")
        .query({ limit: 50, ...query })
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      const { notifications, unreadCount } = notificationListResponseSchema.parse(
        response.body.data,
      );
      expect(countBy(notifications, ({ type }) => type)).toEqual(expected);
      expect(unreadCount).toBe(25);
    });

    it("category=SOCIAL 필터링 시 소셜 알림만 반환해야 한다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "notif-seed-social@test.com",
        password,
      );
      await seedNotifications(user.userId);

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/notifications?category=SOCIAL")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      const notifications = response.body.data.notifications;
      expect(notifications.length).toBe(5);
      const socialTypes = [
        "FOLLOW_NEW",
        "FOLLOW_ACCEPTED",
        "NUDGE_RECEIVED",
        "CHEER_RECEIVED",
        "FRIEND_COMPLETED",
      ];
      for (const notification of notifications) {
        expect(socialTypes).toContain(notification.type);
      }
    });

    it("페이지네이션이 정상 동작해야 한다 (limit=10)", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "notif-seed-page@test.com",
        password,
      );
      await seedNotifications(user.userId);

      // When
      const page1 = await request(testContext.app.getHttpServer())
        .get("/v1/notifications?limit=10")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      expect(page1.body.data.notifications.length).toBe(10);
      expect(page1.body.data.hasMore).toBe(true);
      expect(page1.body.data.nextCursor).toBeDefined();

      // When
      const page2 = await request(testContext.app.getHttpServer())
        .get(`/v1/notifications?limit=10&cursor=${page1.body.data.nextCursor}`)
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      expect(page2.body.data.notifications.length).toBe(10);
      expect(page2.body.data.hasMore).toBe(true);

      // When
      const page3 = await request(testContext.app.getHttpServer())
        .get(`/v1/notifications?limit=10&cursor=${page2.body.data.nextCursor}`)
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      expect(page3.body.data.notifications.length).toBe(7);
      expect(page3.body.data.hasMore).toBe(false);

      const allIds = [
        ...page1.body.data.notifications.map((n: { id: number }) => n.id),
        ...page2.body.data.notifications.map((n: { id: number }) => n.id),
        ...page3.body.data.notifications.map((n: { id: number }) => n.id),
      ];
      const uniqueIds = new Set(allIds);
      expect(uniqueIds.size).toBe(27);
    });

    it("카테고리 + 페이지네이션 조합이 동작해야 한다", async () => {
      // Given
      // TODO 카테고리 알림 19개 (TODO_REMINDER 17 + MORNING_REMINDER 2)
      const user = await testContext.helpers.createVerifiedUser(
        "notif-seed-catpage@test.com",
        password,
      );
      await seedNotifications(user.userId);

      // When
      const page1 = await request(testContext.app.getHttpServer())
        .get("/v1/notifications?category=TODO&limit=10")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      expect(page1.body.data.notifications.length).toBe(10);
      expect(page1.body.data.hasMore).toBe(true);
      const todoTypes = [
        "TODO_REMINDER",
        "TODO_SHARED",
        "DAILY_COMPLETE",
        "MORNING_REMINDER",
        "EVENING_REMINDER",
      ];
      for (const notification of page1.body.data.notifications) {
        expect(todoTypes).toContain(notification.type);
      }

      // When
      const page2 = await request(testContext.app.getHttpServer())
        .get(`/v1/notifications?category=TODO&limit=10&cursor=${page1.body.data.nextCursor}`)
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      expect(page2.body.data.notifications.length).toBe(9);
      expect(page2.body.data.hasMore).toBe(false);
      for (const notification of page2.body.data.notifications) {
        expect(todoTypes).toContain(notification.type);
      }
    });

    it("cursor=0으로 요청하면 400이 아니라 빈 쪽을 준다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "notif-seed-cursor0@test.com",
        password,
      );
      await seedNotifications(user.userId);

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/notifications")
        .query({ limit: 10, cursor: 0 })
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      expect(response.body.data).toMatchObject({ notifications: [], hasMore: false });
    });

    it("MORNING_REMINDER 알림이 치환된 title로 정상 조회되어야 한다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "notif-seed-morning@test.com",
        password,
      );
      await seedNotifications(user.userId);

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/notifications?limit=50")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      const morningReminders = response.body.data.notifications.filter(
        (n: { type: string }) => n.type === "MORNING_REMINDER",
      );
      expect(morningReminders.length).toBe(2);

      const withTodos = morningReminders.find(
        (n: { title: string }) => n.title === "오늘 할일 3개",
      );
      expect(withTodos).toBeDefined();
      expect(withTodos.title).not.toContain("{count}");
      expect(withTodos.body).toBe("미루면 저녁의 내가 울어");

      const noTodos = morningReminders.find(
        (n: { title: string }) => n.title === "할일이 하나도 없다",
      );
      expect(noTodos).toBeDefined();
      expect(noTodos.body).toBe("한가한 거 맞아? 뭐라도 적어봐");
    });

    it("category=TODO 필터로 MORNING_REMINDER가 조회되어야 한다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "notif-seed-todomorning@test.com",
        password,
      );
      await seedNotifications(user.userId);

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/notifications?category=TODO&limit=50")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      const notifications = response.body.data.notifications;
      const morningReminders = notifications.filter(
        (n: { type: string }) => n.type === "MORNING_REMINDER",
      );
      expect(morningReminders.length).toBe(2);

      // 모든 알림이 TODO 카테고리 타입이어야 한다
      const todoTypes = [
        "TODO_REMINDER",
        "TODO_SHARED",
        "DAILY_COMPLETE",
        "MORNING_REMINDER",
        "EVENING_REMINDER",
      ];
      for (const notification of notifications) {
        expect(todoTypes).toContain(notification.type);
      }
    });

    it("category=SOCIAL 필터에 MORNING_REMINDER가 포함되지 않아야 한다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser(
        "notif-seed-nosocial@test.com",
        password,
      );
      await seedNotifications(user.userId);

      // When
      const response = await request(testContext.app.getHttpServer())
        .get("/v1/notifications?category=SOCIAL&limit=50")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);

      // Then
      const morningReminders = response.body.data.notifications.filter(
        (n: { type: string }) => n.type === "MORNING_REMINDER",
      );
      expect(morningReminders.length).toBe(0);
    });
  });

  describe("알림 읽음 처리", () => {
    it("하나를 읽고 나머지를 모두 읽으면 읽은 개수와 남은 개수가 정확히 바뀐다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser("notif-read@test.com", password);
      await seedNotifications(user.userId);
      const server = testContext.app.getHttpServer();
      const authorization = `Bearer ${user.accessToken}`;
      const target = requireRecord(
        await testContext.testDatabase
          .getClient()
          .query.notification.findFirst({ where: { userId: user.userId, isRead: false } }),
      );
      const readUnreadCount = async () => {
        const response = await request(server)
          .get("/v1/notifications/unread-count")
          .set("Authorization", authorization)
          .expect(200);
        return response.body.data;
      };
      const patch = async (path: string) => {
        const response = await request(server)
          .patch(`/v1/notifications/${path}`)
          .set("Authorization", authorization)
          .expect(200);
        return response.body.data;
      };

      // When
      const before = await readUnreadCount();
      const readOne = await patch(`${target.id}/read`);
      const afterOne = await readUnreadCount();
      const readAll = await patch("read-all");
      const afterAll = await readUnreadCount();
      const readAllAgain = await patch("read-all");

      // Then
      expect([before, afterOne, afterAll]).toEqual([
        { unreadCount: 25 },
        { unreadCount: 24 },
        { unreadCount: 0 },
      ]);
      expect(readOne).toEqual({ message: "알림을 읽음 처리했습니다.", readCount: 1 });
      expect(readAll).toEqual({ message: "모든 알림을 읽음 처리했습니다.", readCount: 24 });
      expect(readAllAgain.readCount).toBe(0);
    });

    describe("POST /notifications/:id/opened - 푸시 탭 기록", () => {
      it("탭을 멱등 기록하고 알림을 즉시 읽음 처리한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-opened@test.com",
          password,
        );
        const client = testContext.testDatabase.getClient();
        const [created] = await client
          .insert(notification)
          .values({
            userId: user.userId,
            type: "TODO_REMINDER",
            title: "열림 기록 테스트",
            body: "본문",
          })
          .returning();
        const target = requireRecord(created);

        // When
        const first = await request(testContext.app.getHttpServer())
          .post(`/v1/notifications/${target.id}/opened`)
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);
        const second = await request(testContext.app.getHttpServer())
          .post(`/v1/notifications/${target.id}/opened`)
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);

        // Then
        expect(first.body.data.opened).toBe(true);
        expect(second.body.data.opened).toBe(false);
        const persisted = requireRecord(
          await client.query.notification.findFirst({ where: { id: target.id } }),
        );
        expect(persisted.openedAt).toBeInstanceOf(Temporal.Instant);
        expect(persisted.isRead).toBe(true);
      });
    });

    describe("PATCH /notifications/:id/read - 단일 알림 읽음 처리", () => {
      it("존재하지 않는 알림 읽음 처리 시 404 에러 반환", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-read-404@test.com",
          password,
        );

        // When
        const response = await request(testContext.app.getHttpServer())
          .patch("/v1/notifications/99999/read")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(404);

        // Then
        expect(response.body.success).toBe(false);
        expect(response.body.error.code).toBe("NOTIFICATION_1004");
      });

      it("인증 없이 요청 시 401 에러 반환", async () => {
        // When
        const response = await request(testContext.app.getHttpServer()).patch(
          "/v1/notifications/1/read",
        );

        // Then
        expect(response.status).toBe(401);
      });
    });

    describe("PATCH /notifications/read-all - 모든 알림 읽음 처리", () => {
      it("모든 알림을 읽음 처리한다", async () => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-readall@test.com",
          password,
        );

        // When
        const response = await request(testContext.app.getHttpServer())
          .patch("/v1/notifications/read-all")
          .set("Authorization", `Bearer ${user.accessToken}`)
          .expect(200);

        // Then
        expect(response.body.success).toBe(true);
        expect(response.body.data.message).toBeDefined();
        expect(typeof response.body.data.readCount).toBe("number");
      });
    });
  });

  describe("광고성 푸시 수신 철회", () => {
    it("서명 토큰으로 로그인 없이 동의를 철회한다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser("notif-opt-out@test.com", password);
      const client = testContext.testDatabase.getClient();
      await client
        .insert(userConsent)
        .values({
          userId: user.userId,
          marketingPushAgreedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()),
        })
        .onConflictDoUpdate({
          target: userConsent.userId,
          set: { marketingPushAgreedAt: Temporal.Instant.fromEpochMilliseconds(Date.now()) },
        });
      const tokenPort = testContext.app.get(MarketingPushOptOutTokenPort);

      // When
      const response = await request(testContext.app.getHttpServer())
        .post("/v1/notifications/marketing-push/opt-out")
        .send({ token: tokenPort.issue(UserId.reconstitute(user.userId)) })
        .expect(200);

      // Then
      expect(marketingPushOptOutResponseSchema.parse(response.body.data)).toMatchObject({
        optedOut: true,
        marketingPushWithdrawnAt: expect.any(String),
      });
      const consent = requireRecord(
        await client.query.userConsent.findFirst({ where: { userId: user.userId } }),
      );
      expect(consent.marketingPushAgreedAt).toBeNull();
    });

    it("잘못된 토큰도 동일한 응답을 반환해 토큰 유효성을 노출하지 않는다", async () => {
      // When
      const response = await request(testContext.app.getHttpServer())
        .post("/v1/notifications/marketing-push/opt-out")
        .send({ token: "invalid.token" })
        .expect(200);

      // Then
      // 처리 시각도 유효한 토큰과 같은 모양이라 응답만으로 구별할 수 없다
      expect(
        Object.keys(marketingPushOptOutResponseSchema.parse(response.body.data)).sort(),
      ).toEqual(["marketingPushWithdrawnAt", "optedOut"]);
    });
  });

  describe("앱 버전별 새 알림 노출", () => {
    it("1.12.1 이하 앱은 초대·보상 종료 알림을 받지 못하고 1.13.0부터 알림함에 보인다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser("notif-invite@test.com", password);
      await testContext.testDatabase
        .getClient()
        .insert(notification)
        .values(
          (["FOLLOW_NEW", "INVITE_JOINED", "PREMIUM_GRANT_ENDING"] as const).map((type) => ({
            userId: user.userId,
            type,
            title: type,
            body: type,
          })),
        );

      // When
      const released = await request(testContext.app.getHttpServer())
        .get("/v1/notifications/inbox")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .set("X-App-Version", "1.12.1")
        .expect(200);
      const legacy = await request(testContext.app.getHttpServer())
        .get("/v1/notifications")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .expect(200);
      const updated = await request(testContext.app.getHttpServer())
        .get("/v1/notifications/inbox")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .set("X-App-Version", "1.13.0")
        .expect(200);

      // Then
      const releasedInbox = notificationInboxResponseSchema.parse(released.body.data);
      expect(releasedInbox.notifications.map((item) => item.type)).toEqual(["FOLLOW_NEW"]);
      expect(releasedInbox.unreadCount).toBe(1);
      expect(
        notificationListResponseSchema
          .parse(legacy.body.data)
          .notifications.map((item) => item.type),
      ).toEqual(["FOLLOW_NEW"]);
      const updatedInbox = notificationInboxResponseSchema.parse(updated.body.data);
      expect(updatedInbox.notifications.map((item) => item.type).sort()).toEqual([
        "FOLLOW_NEW",
        "INVITE_JOINED",
        "PREMIUM_GRANT_ENDING",
      ]);
      expect(updatedInbox.unreadCount).toBe(3);
    });

    it.each([
      { name: "버전 헤더 없음", version: undefined, visible: ["FOLLOW_NEW"] },
      { name: "1.12.1", version: "1.12.1", visible: ["FOLLOW_NEW"] },
      {
        name: "1.13.0",
        version: "1.13.0",
        visible: [
          "FOLLOW_NEW",
          "INVITE_JOINED",
          "INVITE_PROGRESS",
          "INVITE_QUALIFY_REMINDER",
          "INVITE_REWARDED",
          "PREMIUM_GRANT_ENDING",
        ],
      },
    ])(
      "$name 앱의 알림함·안 읽은 수는 버전 헤더로 초대·보상 알림을 거르고 구 목록 API는 항상 숨긴다",
      async ({ version, visible }) => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          `notif-gate-${version ?? "none"}@test.com`,
          password,
        );
        await testContext.testDatabase
          .getClient()
          .insert(notification)
          .values(
            (
              [
                "FOLLOW_NEW",
                "INVITE_JOINED",
                "INVITE_REWARDED",
                "INVITE_PROGRESS",
                "INVITE_QUALIFY_REMINDER",
                "PREMIUM_GRANT_ENDING",
              ] as const
            ).map((type) => ({ userId: user.userId, type, title: type, body: type })),
          );
        const get = (path: string) => {
          const call = request(testContext.app.getHttpServer())
            .get(path)
            .set("Authorization", `Bearer ${user.accessToken}`);
          return (version == null ? call : call.set("X-App-Version", version)).expect(200);
        };

        // When
        const [inbox, list, unread] = await Promise.all([
          get("/v1/notifications/inbox"),
          get("/v1/notifications"),
          get("/v1/notifications/inbox/unread-count"),
        ]);

        // Then
        expect(
          notificationInboxResponseSchema
            .parse(inbox.body.data)
            .notifications.map((item) => item.type)
            .sort(),
        ).toEqual(visible);
        expect(
          notificationListResponseSchema
            .parse(list.body.data)
            .notifications.map((item) => item.type),
        ).toEqual(["FOLLOW_NEW"]);
        expect(unread.body.data.unreadCount).toBe(visible.length);
      },
    );
  });

  describe("공지 알림의 앱 이동 경로", () => {
    it("결제 문제 공지는 알림함에 구독 화면 DEEP_LINK를 싣는다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser("notif-billing@test.com", password);

      // When
      await testContext.module
        .get(SendBillingIssueNotificationUseCase)
        .execute({ userId: user.userId });
      const inbox = await request(testContext.app.getHttpServer())
        .get("/v1/notifications/inbox")
        .set("Authorization", `Bearer ${user.accessToken}`)
        .set("X-App-Version", "1.13.0")
        .expect(200);

      // Then
      const [notice] = notificationInboxResponseSchema.parse(inbox.body.data).notifications;
      expect(notice).toMatchObject({
        type: "SYSTEM_NOTICE",
        action: { type: "DEEP_LINK", url: "/settings/subscription" },
      });
    });

    it.each([undefined, "1.13.0"])(
      "연간 갱신 안내는 앱 버전 %s 알림함에 SYSTEM_NOTICE·구독 화면 DEEP_LINK로 보이고 공지 카테고리에 든다",
      async (version) => {
        // Given
        const user = await testContext.helpers.createVerifiedUser(
          "notif-renewal@test.com",
          password,
        );
        const now = new Date();
        await testContext.module.get(UnitOfWorkPort).run(() =>
          testContext.module.get(UpcomingRenewalNotifierPort).notify(
            [
              UpcomingRenewalNotice.reconstitute({
                id: 1,
                userId: user.userId,
                expiresAt: instantFromDate(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)),
                isCurrentChain: true,
              }),
            ],
            instantFromDate(now),
          ),
        );
        const get = (path: string) => {
          const call = request(testContext.app.getHttpServer())
            .get(path)
            .set("Authorization", `Bearer ${user.accessToken}`);
          return (version == null ? call : call.set("X-App-Version", version)).expect(200);
        };

        // When
        const [inbox, notices] = await Promise.all([
          get("/v1/notifications/inbox"),
          get("/v1/notifications?category=NOTICE"),
        ]);

        // Then
        const [notice] = notificationInboxResponseSchema.parse(inbox.body.data).notifications;
        expect(notice).toMatchObject({
          type: "SYSTEM_NOTICE",
          action: { type: "DEEP_LINK", url: "/settings/subscription" },
        });
        expect(
          notificationListResponseSchema
            .parse(notices.body.data)
            .notifications.map((item) => item.type),
        ).toEqual(["SYSTEM_NOTICE"]);
      },
    );
  });

  describe("알림함 요청 언어", () => {
    it("한국어로 만든 알림은 Accept-Language: en 알림함에 영어로 보이고 copyKey 없는 옛 알림은 저장 문구를 준다", async () => {
      // Given
      const user = await testContext.helpers.createVerifiedUser("notif-locale@test.com", password);
      await testContext.module
        .get(SendBillingIssueNotificationUseCase)
        .execute({ userId: user.userId });
      await testContext.testDatabase.getClient().insert(notification).values({
        userId: user.userId,
        type: "FOLLOW_NEW",
        title: "옛 알림 제목",
        body: "옛 알림 본문",
      });
      const korean = createBillingIssueNotificationMessage({ locale: "ko" });
      const english = createBillingIssueNotificationMessage({ locale: "en" });
      const get = (path: string) =>
        request(testContext.app.getHttpServer())
          .get(path)
          .set("Authorization", `Bearer ${user.accessToken}`)
          .set("X-App-Version", "1.13.0")
          .set("Accept-Language", "en")
          .expect(200);

      // When
      const [inbox, list] = await Promise.all([
        get("/v1/notifications/inbox"),
        get("/v1/notifications"),
      ]);

      // Then
      const stored = await testContext.testDatabase
        .getClient()
        .select({ title: notification.title, copyKey: notification.copyKey })
        .from(notification)
        .where(eq(notification.type, "SYSTEM_NOTICE"));
      expect(stored).toEqual([{ title: korean.title, copyKey: korean.copyKey }]);
      for (const items of [
        notificationInboxResponseSchema.parse(inbox.body.data).notifications,
        notificationListResponseSchema.parse(list.body.data).notifications,
      ]) {
        expect(items.find((item) => item.type === "SYSTEM_NOTICE")).toMatchObject({
          title: english.title,
          body: english.body,
        });
        expect(items.find((item) => item.type === "FOLLOW_NEW")).toMatchObject({
          title: "옛 알림 제목",
          body: "옛 알림 본문",
        });
      }
    });
  });

  describe("할 일 알림의 이동 재료", () => {
    it("친구 할 일에 댓글을 받으면 알림함 metadata에 할 일 주인과 날짜를 싣는다", async () => {
      // Given
      const owner = await testContext.helpers.createVerifiedUser(
        "notif-todo-owner@test.com",
        password,
      );
      const friend = await testContext.helpers.createVerifiedUser(
        "notif-todo-friend@test.com",
        password,
      );
      await testContext.helpers.createFriendship(owner, friend);
      const categoryId = await testContext.helpers.getDefaultCategoryId(owner.accessToken);
      const todo = await request(testContext.app.getHttpServer())
        .post("/v1/todos")
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .send({ title: "친구 할 일", categoryId, startDate: "2026-08-14", visibility: "PUBLIC" })
        .expect(201);
      const todoId: number = todo.body.data.todo.id;

      // When
      await request(testContext.app.getHttpServer())
        .post(`/v1/todos/${todoId}/comments`)
        .set("Authorization", `Bearer ${friend.accessToken}`)
        .send({ parentId: null, items: [{ clientRequestId: randomUUID(), content: "응원해" }] })
        .expect(201);
      const inbox = await request(testContext.app.getHttpServer())
        .get("/v1/notifications/inbox")
        .set("Authorization", `Bearer ${owner.accessToken}`)
        .set("X-App-Version", "1.13.0")
        .expect(200);

      // Then
      const [notification] = notificationInboxResponseSchema.parse(inbox.body.data).notifications;
      expect(notification).toMatchObject({
        type: "TODO_SHARED",
        context: { todoId },
        metadata: { todoOwnerId: owner.userId, todoDate: "2026-08-14" },
      });
    });
  });
});
