import { ClsPluginTransactional, TransactionHost } from "@nestjs-cls/transactional";
import { TransactionalAdapterDrizzleOrm } from "@nestjs-cls/transactional-adapter-drizzle-orm";
import { type DynamicModule, Module, type Provider } from "@nestjs/common";
import { Test, type TestingModule } from "@nestjs/testing";
import { ClsModule } from "nestjs-cls";
import { PgBoss } from "pg-boss";

import { OnTodoToggledUseCase } from "#api/modules/identity/user-preferences/application/use-cases/on-todo-toggled.use-case";
import { UpsertPushTimezoneUseCase } from "#api/modules/identity/user-preferences/application/use-cases/upsert-push-timezone.use-case";
import { IDENTITY_USER_PREFERENCES_ACCESS_PROVIDERS } from "#api/modules/identity/user-preferences/identity-user-preferences.providers";
import { MarketingConsentReconfirmPort } from "#api/modules/notification/notifications/application/ports/marketing-consent-reconfirm.port";
import { UnreadNotificationCountReaderPort } from "#api/modules/notification/notifications/application/ports/unread-notification-count.reader.port";
import { SendBillingIssueNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/send-billing-issue-notification.use-case";
import { SendFollowAcceptedNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/send-follow-accepted-notification.use-case";
import { SendFollowRequestNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/send-follow-request-notification.use-case";
import { SendMilestoneNotificationUseCase } from "#api/modules/notification/notifications/application/use-cases/send-milestone-notification.use-case";
import { NotificationQueueAdapter } from "#api/modules/notification/notifications/infrastructure/jobs/notification-queue.adapter";
import { NotificationQueueProcessor } from "#api/modules/notification/notifications/infrastructure/jobs/notification-queue.processor";
import { NOTIFICATION_QUEUE } from "#api/modules/notification/notifications/infrastructure/jobs/notification.queue";
import { DrizzleNotificationReader } from "#api/modules/notification/notifications/infrastructure/persistence/drizzle-notification.reader";
import { NOTIFICATION_NOTIFICATIONS_PROVIDERS } from "#api/modules/notification/notifications/notification-notifications.providers";
import { ReportPushDeviceUseCase } from "#api/modules/notification/push-devices/application/use-cases/report-push-device.use-case";
import { UnregisterPushDeviceUseCase } from "#api/modules/notification/push-devices/application/use-cases/unregister-push-device.use-case";
import { NOTIFICATION_PUSH_DEVICES_PROVIDERS } from "#api/modules/notification/push-devices/notification-push-devices.providers";
import { MarketingPushOptOutTokenPort } from "#api/modules/notification/push-dispatches/application/ports/marketing-push-opt-out-token.port";
import { PushChannelRegistryPort } from "#api/modules/notification/push-dispatches/application/ports/push-channel-registry.port";
import { PushRateLimiterPort } from "#api/modules/notification/push-dispatches/application/ports/push-rate-limiter.port";
import { OptOutMarketingPushUseCase } from "#api/modules/notification/push-dispatches/application/use-cases/opt-out-marketing-push.use-case";
import { ReconcilePushReceiptsUseCase } from "#api/modules/notification/push-dispatches/application/use-cases/reconcile-push-receipts.use-case";
import { InMemoryPushRateLimiterAdapter } from "#api/modules/notification/push-dispatches/infrastructure/adapters/in-memory-push-rate-limiter.adapter";
import { PushDeliveryQueueProcessor } from "#api/modules/notification/push-dispatches/infrastructure/jobs/push-delivery-queue.processor";
import { PUSH_DELIVERY_QUEUE } from "#api/modules/notification/push-dispatches/infrastructure/jobs/push-delivery.queue";
import {
  NOTIFICATION_PUSH_DISPATCHES_PERSISTENCE_PROVIDERS,
  NOTIFICATION_PUSH_DISPATCHES_USE_CASE_PROVIDERS,
} from "#api/modules/notification/push-dispatches/notification-push-dispatches.providers";
import { ExperimentAssignerPort } from "#api/modules/notification/retention-assignments/application/ports/experiment-assigner.port";
import { RetentionConfigPort } from "#api/modules/notification/retention-assignments/application/ports/retention-config.port";
import { DeterministicHashExperimentAssignerAdapter } from "#api/modules/notification/retention-assignments/infrastructure/adapters/deterministic-hash-experiment-assigner.adapter";
import { RetentionQueueProcessor } from "#api/modules/notification/retention-assignments/infrastructure/jobs/retention-queue.processor";
import { DrizzleRetentionAssignmentRepository } from "#api/modules/notification/retention-assignments/infrastructure/persistence/drizzle-retention-assignment.repository";
import {
  NOTIFICATION_RETENTION_ASSIGNMENTS_PERSISTENCE_PROVIDERS,
  NOTIFICATION_RETENTION_ASSIGNMENTS_USE_CASE_PROVIDERS,
} from "#api/modules/notification/retention-assignments/notification-retention-assignments.providers";
import { OPERATIONS_BROADCAST_CAMPAIGNS_PROVIDERS } from "#api/modules/operations/broadcast-campaigns/operations-broadcast-campaigns.providers";
import { CacheStorePort } from "#api/platform/cache/cache-store.port";
import { ClsUnitOfWork } from "#api/platform/database/cls-unit-of-work";
import { DRIZZLE, type DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { PostgresMutationLockAdapter } from "#api/platform/database/postgres-mutation-lock.adapter";
import { InMemoryDedupAdapter } from "#api/platform/dedup/adapters/in-memory-dedup.adapter";
import { DedupProviderPort } from "#api/platform/dedup/dedup-provider.port";
import { AppI18nModule } from "#api/platform/i18n/i18n.module";
import { JobQueueRegistry } from "#api/platform/jobs/job-queue.registry";
import { PgBossJobQueueAdapter } from "#api/platform/jobs/pg-boss-job-queue.adapter";
import { SystemClock } from "#api/platform/time/system-clock";
import { AfterCommitTaskRegistryPort } from "#api/shared/application/ports/after-commit-task.registry.port";
import { ClockPort } from "#api/shared/application/ports/clock.port";
import { JobQueuePort } from "#api/shared/application/ports/job-queue.port";
import { MutationLockPort } from "#api/shared/application/ports/mutation-lock.port";
import { OperationalAlertPort } from "#api/shared/application/ports/operational-alert.port";
import { UnitOfWorkPort } from "#api/shared/application/ports/unit-of-work.port";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import {
  FakePushChannel,
  pushChannelRegistryOf,
} from "#test/doubles/notification/fake-push-channel";
import { InspectableCacheStore } from "#test/doubles/platform/inspectable-cache-store";
import { RecordingOperationalAlert } from "#test/doubles/platform/recording-operational-alert";
import { createJobQueueConfig } from "#test/fixtures/platform/job-queue-config.fixture";
import { suppressLogger } from "#test/setup/suppress-logger";
import { TestDatabase, type TestDatabaseClient } from "#test/setup/test-database";

import { FastJobQueue } from "./fast-job-timing.js";

const PG_BOSS_SCHEMA = "pgboss_critical_processors";

const unexpectedUseCase = {
  execute: async () => {
    throw new Error("Unexpected use-case execution in critical queue harness");
  },
};

@Module({})
class CriticalQueueDatabaseModule {
  static register(client: TestDatabaseClient): DynamicModule {
    return {
      module: CriticalQueueDatabaseModule,
      providers: [{ provide: DRIZZLE, useValue: client }],
      exports: [DRIZZLE],
    };
  }
}

export interface CriticalQueueProcessorHarness {
  readonly client: TestDatabaseClient;
  readonly boss: PgBoss;
  readonly jobQueue: JobQueuePort;
  readonly pushProvider: FakePushChannel;
  readonly module: TestingModule;
  readonly retentionRepository: DrizzleRetentionAssignmentRepository;
  readonly daytimeTimezone: string;
  cleanup(): Promise<void>;
  close(): Promise<void>;
}

export async function createCriticalQueueProcessorHarness(): Promise<CriticalQueueProcessorHarness> {
  await using resources = new AsyncDisposableStack();
  const testDatabase = new TestDatabase();
  const client = await testDatabase.start();
  resources.defer(() => testDatabase.stop());
  const connectionString = testDatabase.getConnectionUri();
  const daytimeTimezone = findDaytimeTimezone(new Date());

  const migrator = new PgBoss({
    connectionString,
    schema: PG_BOSS_SCHEMA,
    migrate: true,
    createSchema: true,
    useListenNotify: false,
  });
  try {
    await migrator.start();
  } finally {
    await migrator.stop({ graceful: true, timeout: 10_000, close: true });
  }

  const boss = new PgBoss({
    connectionString,
    schema: PG_BOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    max: 5,
    useListenNotify: false,
  });
  const pushProvider = new FakePushChannel();
  const cacheStore = new InspectableCacheStore({ defaultTtlMs: 60_000, maxItems: 100 });
  const databaseModule = CriticalQueueDatabaseModule.register(client);
  const builder = Test.createTestingModule({
    imports: [
      AppI18nModule,
      databaseModule,
      ClsModule.forRoot({
        global: true,
        plugins: [
          new ClsPluginTransactional({
            imports: [databaseModule],
            adapter: new TransactionalAdapterDrizzleOrm({ drizzleInstanceToken: DRIZZLE }),
          }),
        ],
      }),
    ],
    providers: [
      ClsUnitOfWork,
      { provide: UnitOfWorkPort, useExisting: ClsUnitOfWork },
      { provide: AfterCommitTaskRegistryPort, useExisting: ClsUnitOfWork },
      { provide: ClockPort, useClass: SystemClock },
      { provide: MutationLockPort, useClass: PostgresMutationLockAdapter },
      JobQueueRegistry,
      {
        provide: JobQueuePort,
        inject: [TransactionHost, JobQueueRegistry],
        useFactory: (
          transactionHost: TransactionHost<DrizzleTransactionalAdapter>,
          registry: JobQueueRegistry,
        ) =>
          new FastJobQueue(
            new PgBossJobQueueAdapter(boss, transactionHost, registry, createJobQueueConfig()),
          ),
      },
      ...notificationProviders(pushProvider, cacheStore),
      ...retentionProviders(),
      ...IDENTITY_USER_PREFERENCES_ACCESS_PROVIDERS,
      ...OPERATIONS_BROADCAST_CAMPAIGNS_PROVIDERS,
      { provide: OperationalAlertPort, useValue: new RecordingOperationalAlert() },
    ],
  });
  for (const useCase of [
    OnTodoToggledUseCase,
    UpsertPushTimezoneUseCase,
    SendFollowRequestNotificationUseCase,
    SendFollowAcceptedNotificationUseCase,
    SendBillingIssueNotificationUseCase,
    SendMilestoneNotificationUseCase,
    ReconcilePushReceiptsUseCase,
    ReportPushDeviceUseCase,
    UnregisterPushDeviceUseCase,
    OptOutMarketingPushUseCase,
  ]) {
    builder.overrideProvider(useCase).useValue(unexpectedUseCase);
  }

  const module = await builder.compile();
  resources.defer(() => module.close());
  suppressLogger();

  const jobQueue = module.get(JobQueuePort);
  resources.defer(() => jobQueue.stop());
  await jobQueue.start();
  await module.init();

  const retentionRepository = module.get(DrizzleRetentionAssignmentRepository);
  const lifetime = resources.move();
  return {
    client,
    boss,
    jobQueue,
    pushProvider,
    module,
    retentionRepository,
    daytimeTimezone,
    cleanup: async () => {
      await testDatabase.cleanup();
      await boss.deleteAllJobs(NOTIFICATION_QUEUE.name);
      // DB 정리가 dispatch id를 처음부터 다시 쓰므로 같은 publication key로 남은 지난 발송 작업을 지운다
      await boss.deleteAllJobs(PUSH_DELIVERY_QUEUE.name);
      pushProvider.clear();
      await cacheStore.reset();
    },
    close: () => lifetime.disposeAsync(),
  };
}

function notificationProviders(
  pushProvider: FakePushChannel,
  cacheStore: CacheStorePort,
): Provider[] {
  return [
    ...NOTIFICATION_NOTIFICATIONS_PROVIDERS,
    ...NOTIFICATION_PUSH_DEVICES_PROVIDERS,
    ...NOTIFICATION_PUSH_DISPATCHES_PERSISTENCE_PROVIDERS,
    ...NOTIFICATION_PUSH_DISPATCHES_USE_CASE_PROVIDERS,
    {
      provide: UnreadNotificationCountReaderPort,
      useClass: DrizzleNotificationReader,
    },
    NotificationQueueAdapter,
    NotificationQueueProcessor,
    PushDeliveryQueueProcessor,
    { provide: PushChannelRegistryPort, useValue: pushChannelRegistryOf(pushProvider) },
    { provide: PushRateLimiterPort, useClass: InMemoryPushRateLimiterAdapter },
    {
      provide: MarketingPushOptOutTokenPort,
      useValue: {
        issue: (userId: UserId) => `fake-opt-out:${userId.value}`,
        verify: (token: string) =>
          token.startsWith("fake-opt-out:")
            ? UserId.reconstitute(token.slice("fake-opt-out:".length))
            : null,
      },
    },
    {
      provide: MarketingConsentReconfirmPort,
      useValue: {
        listMarketingReconfirmTargets: unexpectedUseCase.execute,
        claimMarketingReconfirm: unexpectedUseCase.execute,
      } satisfies MarketingConsentReconfirmPort,
    },
    {
      provide: CacheStorePort,
      useValue: cacheStore,
    },
    InMemoryDedupAdapter,
    { provide: DedupProviderPort, useExisting: InMemoryDedupAdapter },
  ];
}

function retentionProviders(): Provider[] {
  const config: RetentionConfigPort = {
    enabled: true,
    treatmentPercent: 100,
  };
  return [
    RetentionQueueProcessor,
    ...NOTIFICATION_RETENTION_ASSIGNMENTS_PERSISTENCE_PROVIDERS,
    ...NOTIFICATION_RETENTION_ASSIGNMENTS_USE_CASE_PROVIDERS,
    { provide: RetentionConfigPort, useValue: config },
    { provide: ExperimentAssignerPort, useClass: DeterministicHashExperimentAssignerAdapter },
  ];
}

function findDaytimeTimezone(now: Date): string {
  const candidates = [
    "Pacific/Pago_Pago",
    "Pacific/Honolulu",
    "America/Anchorage",
    "America/Los_Angeles",
    "America/Denver",
    "America/Chicago",
    "America/New_York",
    "America/Halifax",
    "America/Sao_Paulo",
    "Atlantic/South_Georgia",
    "Atlantic/Azores",
    "Europe/London",
    "Europe/Paris",
    "Europe/Helsinki",
    "Asia/Dubai",
    "Asia/Karachi",
    "Asia/Dhaka",
    "Asia/Bangkok",
    "Asia/Shanghai",
    "Asia/Seoul",
    "Australia/Brisbane",
    "Pacific/Noumea",
    "Pacific/Auckland",
    "Pacific/Apia",
    "Pacific/Kiritimati",
  ];
  for (const timezone of candidates) {
    const hour = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        hour: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(now)
        .find((part) => part.type === "hour")?.value ?? "0",
    );
    if (9 <= hour && hour < 20) {
      return timezone;
    }
  }
  throw new Error("No daytime IANA timezone available for retention test");
}
