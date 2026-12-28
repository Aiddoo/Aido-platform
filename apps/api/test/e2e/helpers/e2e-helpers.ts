import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import request from "supertest";

import { DRIZZLE, type Database } from "#api/platform/database/database.client";
import { user as userTable } from "#api/platform/database/schema/index";
import type { FakeEmailSender } from "#test/doubles/notification/fake-email-sender";

export interface VerifiedUser {
  accessToken: string;
  userId: string;
  userTag: string;
}

export class E2eHelpers {
  readonly #app: INestApplication;
  readonly #fakeEmailService: FakeEmailSender;

  constructor(app: INestApplication, fakeEmailService: FakeEmailSender) {
    this.#app = app;
    this.#fakeEmailService = fakeEmailService;
  }

  async registerUser(email: string, password: string, options?: { name?: string }): Promise<void> {
    await request(this.#app.getHttpServer())
      .post("/v1/auth/register")
      .send({
        email,
        password,
        passwordConfirm: password,
        name: options?.name,
        termsAgreed: true,
        privacyAgreed: true,
      })
      .expect(201);
  }

  async verifyUser(email: string): Promise<string> {
    const code = this.#fakeEmailService.getLastCode(email);
    const response = await request(this.#app.getHttpServer())
      .post("/v1/auth/verify-email")
      .send({ email, code })
      .expect(200);

    return response.body.data.accessToken;
  }

  async createVerifiedUser(
    email: string,
    password: string,
    options?: { name?: string },
  ): Promise<VerifiedUser> {
    await this.registerUser(email, password, options);

    const code = this.#fakeEmailService.getLastCode(email);
    const response = await request(this.#app.getHttpServer())
      .post("/v1/auth/verify-email")
      .send({ email, code })
      .expect(200);

    return {
      accessToken: response.body.data.accessToken,
      userId: response.body.data.userId,
      userTag: response.body.data.userTag,
    };
  }

  async createAdminUser(email: string, password: string): Promise<VerifiedUser> {
    const user = await this.createVerifiedUser(email, password);
    const database = this.#app.get<Database>(DRIZZLE);
    await database.update(userTable).set({ role: "ADMIN" }).where(eq(userTable.id, user.userId));
    const { accessToken } = await this.loginUser(email, password);
    return { ...user, accessToken };
  }

  async loginUser(
    email: string,
    password: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const response = await request(this.#app.getHttpServer())
      .post("/v1/auth/login")
      .send({ email, password })
      .expect(200);

    return {
      accessToken: response.body.data.accessToken,
      refreshToken: response.body.data.refreshToken,
    };
  }

  async createFriendship(user1: VerifiedUser, user2: VerifiedUser): Promise<void> {
    // user1 -> user2 팔로우 요청
    await request(this.#app.getHttpServer())
      .post(`/v1/follows/${user2.userTag}`)
      .set("Authorization", `Bearer ${user1.accessToken}`)
      .expect(201);

    // user2 -> user1 맞팔로우 (친구 성립)
    await request(this.#app.getHttpServer())
      .post(`/v1/follows/${user1.userTag}`)
      .set("Authorization", `Bearer ${user2.accessToken}`)
      .expect(201);
  }

  async getDefaultCategoryId(accessToken: string): Promise<number> {
    const response = await request(this.#app.getHttpServer())
      .get("/v1/todo-categories")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    const categories = response.body.data.items;
    const defaultCategory =
      categories.find((c: { name: string }) => c.name === "할 일") || categories[0];
    return defaultCategory.id;
  }
}
