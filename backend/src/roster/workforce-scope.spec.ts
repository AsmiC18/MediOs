import { ForbiddenException } from '@nestjs/common';
import { RosterService } from './roster.service';
import { LeaveService } from '../leave/leave.service';

describe('Workforce branch boundaries', () => {
  const actor={sub:'manager',hospitalId:'hospital',branchId:'a'};
  it('rejects roster and leave writes for staff assigned to another branch', async () => {
    const prisma={user:{findUnique:jest.fn().mockResolvedValue({id:'staff',hospitalId:'hospital',branchId:'b'})}};
    await expect(new RosterService(prisma as never,{} as never).create(actor,{userId:'staff',date:'2026-12-16',shiftStartTime:'09:00',shiftEndTime:'17:00'})).rejects.toThrow(ForbiddenException);
    await expect(new LeaveService(prisma as never,{} as never).create(actor,{userId:'staff',startAt:'2026-12-16T09:00:00Z',endAt:'2026-12-16T17:00:00Z'})).rejects.toThrow(ForbiddenException);
  });
  it('reports the actual UTC fallback and configured schedule timezone', async () => {
    const prisma={hospital:{findUnique:jest.fn().mockResolvedValue({defaultWorkSchedule:null})}};
    const service=new RosterService(prisma as never,{} as never);
    expect((await service.calendarContext({...actor,branchId:null})).timezone).toBe('UTC');
    prisma.hospital.findUnique.mockResolvedValue({defaultWorkSchedule:{hospitalId:'hospital',timezone:'Asia/Kolkata',workStartTime:'09:00',workEndTime:'17:00'}} as never);
    expect((await service.calendarContext({...actor,branchId:null})).timezone).toBe('Asia/Kolkata');
  });
  it('includes leave spanning a calendar window and exposes only staff display identifiers', async () => {
    const findMany=jest.fn().mockResolvedValue([]);
    const service=new LeaveService({leave:{findMany}} as never,{} as never);
    await service.findAll(actor,{from:'2026-12-16T00:00:00Z',to:'2026-12-17T00:00:00Z'});
    expect(findMany.mock.calls[0][0]).toMatchObject({where:{hospitalId:'hospital',branchId:'a',
      endAt:{gt:new Date('2026-12-16T00:00:00Z')},startAt:{lt:new Date('2026-12-17T00:00:00Z')}},
      include:{user:{select:{id:true,name:true}}}});
  });
});
