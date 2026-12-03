import { readFileSync } from 'fs';
import { join } from 'path';

describe('UsersController permission metadata', () => {
  const path = join(__dirname, 'users.controller.ts');

  it('wires JWT and permissions guards at class level', () => {
    const source = readFileSync(path, 'utf8');
    expect(source).toContain('@UseGuards(JwtAuthGuard, PermissionsGuard)');
  });

  it('requires users:read for list and profile', () => {
    const source = readFileSync(path, 'utf8');
    expect(source).toMatch(
      /@Get\(\)[\s\S]*@RequirePermissions\('users:read'\)/,
    );
    expect(source).toMatch(
      /@Get\(':id'\)[\s\S]*@RequirePermissions\('users:read'\)/,
    );
  });

  it('requires users:manage for create, update, status, role, and branch', () => {
    const source = readFileSync(path, 'utf8');
    expect(source).toMatch(
      /@Post\(\)[\s\S]*@RequirePermissions\('users:manage'\)/,
    );
    expect(source).toMatch(
      /@Patch\(':id'\)[\s\S]*@RequirePermissions\('users:manage'\)/,
    );
    expect(source).toMatch(
      /@Patch\(':id\/status'\)[\s\S]*@RequirePermissions\('users:manage'\)/,
    );
    expect(source).toMatch(
      /@Patch\(':id\/role'\)[\s\S]*@RequirePermissions\('users:manage'\)/,
    );
    expect(source).toMatch(
      /@Patch\(':id\/branch'\)[\s\S]*@RequirePermissions\('users:manage'\)/,
    );
  });
});