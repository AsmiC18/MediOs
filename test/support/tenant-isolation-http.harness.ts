import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import {
  connectIsolatedTenantDatabase,
  IsolatedTenantDatabaseHandle,
} from '../../src/test-support/tenant-isolation/isolated-tenant-database';
import {
  collectIsolatedDatabaseEvidence,
  ISOLATED_E2E_DATABASE_NAME,
} from './isolated-test-database.util';
import { databaseNameFromUrl } from './database-url.util';
import {
  buildTenantIsolationWorld,
  destroyTenantIsolationWorld,
  TenantIsolationWorld,
} from '../../src/test-support/tenant-isolation/tenant-isolation-world';
import {
  seedStaffAuthSessionsForTenantWorld,
  StaffSessionIdMap,
} from './tenant-staff-auth-sessions.util';

export type TenantIsolationHttpContext = {
  app: INestApplication<App> | null;
  prisma: PrismaClient | null;
  world: TenantIsolationWorld | null;
  staffSessionIds: StaffSessionIdMap | null;
  dbReady: boolean;
  activeDatabaseName: string | null;
  connect: () => Promise<void>;
  close: () => Promise<void>;
};

export function createTenantIsolationHttpContext(): TenantIsolationHttpContext {
  let handle: IsolatedTenantDatabaseHandle | null = null;
  let app: INestApplication<App> | null = null;
  let world: TenantIsolationWorld | null = null;

  const ctx: TenantIsolationHttpContext = {
    app: null,
    prisma: null,
    world: null,
    staffSessionIds: null,
    dbReady: false,
    activeDatabaseName: null,
    connect: async () => {
      const explicitTenant = process.env.TENANT_TEST_DATABASE_URL?.trim();
      if (explicitTenant) {
        const name = databaseNameFromUrl(explicitTenant);
        if (name !== ISOLATED_E2E_DATABASE_NAME) {
          ctx.dbReady = false;
          return;
        }
      } else {
        const configured = process.env.DATABASE_URL?.trim();
        if (!configured) {
          ctx.dbReady = false;
          return;
        }
        const evidence = await collectIsolatedDatabaseEvidence(configured);
        if (!evidence.isolated) {
          ctx.dbReady = false;
          return;
        }
        process.env.TENANT_TEST_DATABASE_URL = configured;
      }

      handle = await connectIsolatedTenantDatabase();
      if (!handle) {
        ctx.dbReady = false;
        return;
      }

      const databaseUrl = process.env.TENANT_TEST_DATABASE_URL?.trim();
      if (databaseUrl) {
        process.env.DATABASE_URL = databaseUrl;
      }

      ctx.activeDatabaseName = handle.evidence.activeDatabaseName;
      ctx.prisma = handle.prisma;
      ctx.dbReady = true;

      world = await buildTenantIsolationWorld(handle.prisma);
      ctx.world = world;
      ctx.staffSessionIds = await seedStaffAuthSessionsForTenantWorld(
        handle.prisma,
        world,
      );

      const moduleFixture: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleFixture.createNestApplication();
      app.useGlobalPipes(
        new ValidationPipe({
          whitelist: true,
          forbidNonWhitelisted: true,
          transform: true,
        }),
      );
      await app.init();
      ctx.app = app;
    },
    close: async () => {
      if (app) {
        await app.close();
        app = null;
        ctx.app = null;
      }
      if (handle && world) {
        await destroyTenantIsolationWorld(handle.prisma, world);
      }
      if (handle) {
        await handle.prisma.$disconnect();
      }
      handle = null;
      world = null;
      ctx.world = null;
      ctx.staffSessionIds = null;
      ctx.prisma = null;
      ctx.dbReady = false;
    },
  };

  return ctx;
}