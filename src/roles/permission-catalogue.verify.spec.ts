import {
  GLOBAL_PERMISSION_CATALOGUE,
  verifyGlobalPermissionCatalogue,
} from './permission-catalogue';

describe('verifyGlobalPermissionCatalogue', () => {
  it('reports ok when every catalogue permission exists with matching description', async () => {
    const rows = GLOBAL_PERMISSION_CATALOGUE.map((entry) => ({
      name: entry.name,
      description: entry.description,
    }));
    const prisma = {
      permission: {
        findMany: jest.fn().mockResolvedValue(rows),
      },
    };

    const result = await verifyGlobalPermissionCatalogue(prisma as never);

    expect(result.ok).toBe(true);
    expect(result.expectedCount).toBe(GLOBAL_PERMISSION_CATALOGUE.length);
    expect(result.matchedCount).toBe(GLOBAL_PERMISSION_CATALOGUE.length);
    expect(result.missingNames).toEqual([]);
    expect(result.descriptionMismatches).toEqual([]);
  });

  it('reports missing names and description mismatches', async () => {
    const first = GLOBAL_PERMISSION_CATALOGUE[0]!;
    const prisma = {
      permission: {
        findMany: jest.fn().mockResolvedValue([
          {
            name: first.name,
            description: 'stale description',
          },
        ]),
      },
    };

    const result = await verifyGlobalPermissionCatalogue(prisma as never);

    expect(result.ok).toBe(false);
    expect(result.matchedCount).toBe(1);
    expect(result.missingNames.length).toBe(GLOBAL_PERMISSION_CATALOGUE.length - 1);
    expect(result.descriptionMismatches).toEqual([
      {
        name: first.name,
        expected: first.description,
        actual: 'stale description',
      },
    ]);
  });
});