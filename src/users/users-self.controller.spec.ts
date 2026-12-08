import { readFileSync } from 'fs';
import { join } from 'path';

describe('UsersSelfController wiring', () => {
  const path = join(__dirname, 'users-self.controller.ts');

  it('exposes GET /users/me with JWT guard only', () => {
    const source = readFileSync(path, 'utf8');
    expect(source).toContain("@Controller('users')");
    expect(source).toContain("@Get('me')");
    expect(source).toContain("@Patch('me/password')");
    expect(source).toContain('@UseGuards(JwtAuthGuard)');
    expect(source).not.toContain('PermissionsGuard');
    expect(source).not.toContain('@RequirePermissions');
  });
});