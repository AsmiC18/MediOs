import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AbdmEnvironmentService } from './abdm-environment.service';

export type MockAbhaVerifyResult = {
  verified: boolean;
};

@Injectable()
export class AbdmGatewayService {
  constructor(private readonly environmentService: AbdmEnvironmentService) {}

  async verifyAbha(_input: { patientId: string }): Promise<MockAbhaVerifyResult> {
    const mode =
      this.environmentService.getRuntimeMode?.() ??
      (this.environmentService.isMockMode() ? 'mock' : 'live');

    if (mode === 'mock') {
      return {
        verified: true,
      };
    }

    if (mode === 'disabled') {
      throw new ServiceUnavailableException('ABDM integration is disabled');
    }

    throw new ServiceUnavailableException(
      'Live ABHA verification is not implemented',
    );
  }
}
