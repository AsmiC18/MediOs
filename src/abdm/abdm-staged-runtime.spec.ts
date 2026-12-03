import { ServiceUnavailableException } from '@nestjs/common';
import { AbdmBridgeService } from './abdm-bridge.service';
import { AbdmCertificateService } from './abdm-certificate.service';
import { AbdmEnvironmentService } from './abdm-environment.service';
import { AbdmGatewayService } from './abdm-gateway.service';
import { AbdmHeadersService } from './abdm-headers.service';
import { AbdmHfrSearchService } from './abdm-hfr-search.service';
import { AbdmLinkTokenService } from './abdm-link-token.service';
import { AbdmSessionService } from './abdm-session.service';
import { abdmFetch } from './utils/abdm-http.util';

jest.mock('./utils/abdm-http.util', () => {
  const actual = jest.requireActual<typeof import('./utils/abdm-http.util')>(
    './utils/abdm-http.util',
  );
  return {
    ...actual,
    abdmFetch: jest.fn(),
  };
});

const abdmFetchMock = jest.mocked(abdmFetch);

describe('ABDM staged runtime outbound guards', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    abdmFetchMock.mockReset();
  });

  function disableProduction(): AbdmEnvironmentService {
    process.env.NODE_ENV = 'production';
    delete process.env.ABDM_ENABLED;
    process.env.ABDM_MOCK_MODE = 'false';
    return new AbdmEnvironmentService();
  }

  it('does not call the gateway from session, link-token, bridge, certificate, or HFR search when disabled', async () => {
    const environmentService = disableProduction();
    const headersService = new AbdmHeadersService(environmentService);
    const sessionService = new AbdmSessionService(environmentService);
    const linkTokenService = new AbdmLinkTokenService(
      environmentService,
      sessionService,
      headersService,
    );
    const bridgeService = new AbdmBridgeService(
      environmentService,
      sessionService,
      headersService,
    );
    const certificateService = new AbdmCertificateService(
      environmentService,
      sessionService,
      headersService,
    );
    const hfrSearchService = new AbdmHfrSearchService(
      environmentService,
      sessionService,
      headersService,
    );

    await expect(sessionService.getAccessToken()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(
      linkTokenService.requestDemographicLinkToken({
        abhaNumber: '12345678901234',
        demographics: {
          name: 'Test Patient',
          gender: 'M',
          yearOfBirth: 1990,
        },
        hipId: 'HIP-1',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      bridgeService.updateBridgeUrl('https://example.test/callback'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(bridgeService.listBridgeServices()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(certificateService.getPublicKey()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(
      hfrSearchService.search({ facilityId: 'IN3410000261' }),
    ).rejects.toThrow(/ABDM integration is disabled/);

    expect(abdmFetchMock).not.toHaveBeenCalled();
  });

  it('keeps mock ABHA verification on the mock path only', async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.ABDM_ENABLED;
    delete process.env.ABDM_MOCK_MODE;
    const gateway = new AbdmGatewayService(new AbdmEnvironmentService());

    await expect(gateway.verifyAbha({ patientId: 'patient-1' })).resolves.toEqual({
      verified: true,
    });
    expect(abdmFetchMock).not.toHaveBeenCalled();
  });

  it('returns 503 for live ABHA verification because it is not implemented', async () => {
    process.env.NODE_ENV = 'production';
    process.env.ABDM_ENABLED = 'true';
    process.env.ABDM_MOCK_MODE = 'false';
    const gateway = new AbdmGatewayService(new AbdmEnvironmentService());

    await expect(gateway.verifyAbha({ patientId: 'patient-1' })).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(gateway.verifyAbha({ patientId: 'patient-1' })).rejects.toThrow(
      /Live ABHA verification is not implemented/,
    );
    expect(abdmFetchMock).not.toHaveBeenCalled();
  });

  it('returns 503 for ABHA verification while integration is disabled', async () => {
    const gateway = new AbdmGatewayService(disableProduction());

    await expect(gateway.verifyAbha({ patientId: 'patient-1' })).rejects.toThrow(
      /ABDM integration is disabled/,
    );
    expect(abdmFetchMock).not.toHaveBeenCalled();
  });
});
