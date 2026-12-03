import { readFileSync } from 'fs';
import { join } from 'path';

describe('HospitalsController Razorpay config permissions', () => {
  const hospitalsControllerPath = join(__dirname, 'hospitals.controller.ts');
  const source = readFileSync(hospitalsControllerPath, 'utf8');

  it('GET razorpay-config requires hospitals:read', () => {
    expect(source).toMatch(
      /@Get\('hospitals\/me\/razorpay-config'\)[\s\S]*@RequirePermissions\('hospitals:read'\)/,
    );
    expect(source).toMatch(
      /@Get\('hospitals\/:id\/razorpay-config'\)[\s\S]*@RequirePermissions\('hospitals:read'\)/,
    );
  });

  it('mutations require hospitals:razorpay:manage', () => {
    expect(source).toMatch(
      /@Put\('hospitals\/me\/razorpay-config'\)[\s\S]*@RequirePermissions\('hospitals:razorpay:manage'\)/,
    );
    expect(source).toMatch(
      /@Put\('hospitals\/:id\/razorpay-config'\)[\s\S]*@RequirePermissions\('hospitals:razorpay:manage'\)/,
    );
    expect(source).toMatch(
      /@Post\('hospitals\/me\/razorpay-config\/rotate-webhook-token'\)[\s\S]*@RequirePermissions\('hospitals:razorpay:manage'\)/,
    );
    expect(source).toMatch(
      /@Post\('hospitals\/:id\/razorpay-config\/rotate-webhook-token'\)[\s\S]*@RequirePermissions\('hospitals:razorpay:manage'\)/,
    );
  });
});