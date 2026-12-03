import { ServiceUnavailableException } from '@nestjs/common';
import { AbdmEnvironmentService } from './abdm-environment.service';

describe('AbdmEnvironmentService runtime mode', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function service(): AbdmEnvironmentService {
    return new AbdmEnvironmentService();
  }

  it('keeps development mock behavior when ABDM_ENABLED is unset', () => {
    process.env.NODE_ENV = 'test';
    delete process.env.ABDM_ENABLED;
    delete process.env.ABDM_MOCK_MODE;
    delete process.env.ABDM_ENV;

    const info = service().getEnvironmentInfo();

    expect(info.runtimeMode).toBe('mock');
    expect(info.integrationEnabled).toBe(true);
    expect(info.mockMode).toBe(true);
    expect(info.liveAbhaVerification).toBe(false);
  });

  it('disables development when mock mode is explicitly off and ABDM is not enabled', () => {
    process.env.NODE_ENV = 'development';
    process.env.ABDM_MOCK_MODE = 'false';
    delete process.env.ABDM_ENABLED;

    const env = service();
    expect(env.getRuntimeMode()).toBe('disabled');
    expect(env.getEnvironmentInfo().integrationEnabled).toBe(false);
    expect(env.getEnvironmentInfo().liveAbhaVerification).toBe(false);
    expect(() => env.assertLiveOperationsAllowed()).toThrow(
      ServiceUnavailableException,
    );
  });

  it('uses live mode in development only when ABDM_ENABLED=true and mock mode is off', () => {
    process.env.NODE_ENV = 'development';
    process.env.ABDM_MOCK_MODE = 'false';
    process.env.ABDM_ENABLED = 'true';

    const env = service();
    expect(env.getRuntimeMode()).toBe('live');
    expect(env.getEnvironmentInfo().liveAbhaVerification).toBe(false);
    expect(() => env.assertLiveOperationsAllowed()).not.toThrow();
  });

  it('disables production when ABDM_ENABLED is unset', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.ABDM_ENABLED;
    delete process.env.ABDM_MOCK_MODE;
    delete process.env.ABDM_ENV;

    const env = service();
    const info = env.getEnvironmentInfo();

    expect(env.isMockMode()).toBe(false);
    expect(info.runtimeMode).toBe('disabled');
    expect(info.integrationEnabled).toBe(false);
    expect(info.mockMode).toBe(false);
    expect(info.liveAbhaVerification).toBe(false);
    expect(() => env.assertLiveOperationsAllowed()).toThrow(
      /ABDM integration is disabled/,
    );
  });

  it('does not treat ABDM_MOCK_MODE=true as mock runtime in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.ABDM_MOCK_MODE = 'true';
    delete process.env.ABDM_ENABLED;

    const env = service();
    expect(env.isMockMode()).toBe(false);
    expect(env.getRuntimeMode()).toBe('disabled');
  });

  it('reports live mode in production only when ABDM_ENABLED=true', () => {
    process.env.NODE_ENV = 'production';
    process.env.ABDM_ENABLED = 'true';
    process.env.ABDM_MOCK_MODE = 'false';

    const info = service().getEnvironmentInfo();
    expect(info.runtimeMode).toBe('live');
    expect(info.integrationEnabled).toBe(true);
    expect(info.mockMode).toBe(false);
    expect(info.liveAbhaVerification).toBe(false);
  });

  it('keeps ABDM_ENV=production without NODE_ENV=production off the mock path', () => {
    process.env.NODE_ENV = 'test';
    process.env.ABDM_ENV = 'production';
    delete process.env.ABDM_MOCK_MODE;
    delete process.env.ABDM_ENABLED;

    const env = service();
    expect(env.isMockMode()).toBe(false);
    expect(env.getRuntimeMode()).toBe('disabled');
  });
});
