import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ResourcesService } from './resources.service';
import { LinkResourceStaffDto } from './dto/link-resource-staff.dto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

describe('Doctor resource staff linking', () => {
  const actor = { sub: 'operator', hospitalId: 'hospital', branchId: null };
  const resource = { id:'resource', hospitalId:'hospital', branchId:null, userId:null, type:'DOCTOR', status:'ACTIVE' };
  const staff = { id:'staff', hospitalId:'hospital', branchId:null, status:'ACTIVE' };
  function setup(resourceOverrides = {}, staffOverrides = {}) {
    const prisma = { resource: { findUnique: jest.fn().mockResolvedValue({ ...resource,...resourceOverrides }),
      update: jest.fn().mockImplementation(({data}) => Promise.resolve({...resource,...resourceOverrides,...data})) },
      user: { findUnique: jest.fn().mockResolvedValue({...staff,...staffOverrides}) } };
    const audit = { log: jest.fn() };
    return { prisma, audit, service: new ResourcesService(prisma as never,audit as never) };
  }
  it('links active staff, audits identifiers, and supports explicit unlink', async () => {
    const {service,audit}=setup();expect((await service.linkStaff(actor,'resource',{userId:'staff'})).userId).toBe('staff');
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({action:'RESOURCE_STAFF_LINK_CHANGED',metadata:{previousUserId:null,userId:'staff'}}));
    const linked=setup({userId:'staff'});expect((await linked.service.linkStaff(actor,'resource',{userId:null})).userId).toBeNull();
  });
  it.each([
    [{type:'ROOM'}, {}, BadRequestException], [{}, {status:'INACTIVE'}, BadRequestException],
    [{}, {hospitalId:'other'}, NotFoundException], [{branchId:'a'}, {branchId:'b'}, ForbiddenException],
    [{}, {branchId:'a'}, BadRequestException],
  ])('rejects invalid resource/staff combinations', async (resourceOverrides,staffOverrides,error) => {
    const {service,prisma}=setup(resourceOverrides,staffOverrides);
    await expect(service.linkStaff(actor,'resource',{userId:'staff'})).rejects.toThrow(error);
    expect(prisma.resource.update).not.toHaveBeenCalled();
  });
  it('reports duplicate staff links as a conflict', async () => {
    const {service,prisma}=setup();prisma.resource.update.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Duplicate',{code:'P2002',clientVersion:'6'}));
    await expect(service.linkStaff(actor,'resource',{userId:'staff'})).rejects.toThrow(ConflictException);
  });
  it('requires an explicit UUID or null, rather than treating a missing value as unlink', async () => {
    expect(await validate(plainToInstance(LinkResourceStaffDto,{}))).toHaveLength(1);
    expect(await validate(plainToInstance(LinkResourceStaffDto,{userId:null}))).toHaveLength(0);
  });
});
