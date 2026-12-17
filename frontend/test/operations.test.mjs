import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { availableBeds, dateRange, triagePayload, terminalVisits } from '../src/features/operations/operationsData.js';

test('allocation choices exclude occupied, maintenance, inactive and other-branch beds', () => {
  const beds = [{ id: 'free', branchId: 'a', status: 'AVAILABLE' }, { id: 'other', branchId: 'b', status: 'AVAILABLE' }, ...['OCCUPIED', 'MAINTENANCE', 'INACTIVE'].map(status => ({ id: status, status, branchId: 'a' }))];
  assert.deepEqual(availableBeds(beds, 'a').map(bed => bed.id), ['free']);
});
test('triage omits unrecorded values and preserves measured zero saturation and pain', () => {
  assert.deepEqual(triagePayload({ priority: 'URGENT', temperature: '', oxygenSaturation: '0', painScore: '0', notes: ' test ' }), { priority: 'URGENT', oxygenSaturation: 0, painScore: 0, notes: 'test' });
  assert.throws(() => triagePayload({ priority: 'NORMAL', heartRate: 'abc' }));
  assert.throws(() => triagePayload({ priority: 'NORMAL', heartRate: '10.5' }));
  assert.throws(() => triagePayload({ priority: 'NORMAL', temperature: '29' }));
  assert.throws(() => triagePayload({ priority: 'Critical' }));
  assert.ok(terminalVisits.includes('ADMITTED'));
});
test('attendance date range includes its last day and rejects reversed ranges', () => {
  assert.deepEqual(dateRange('2026-12-17', '2026-12-17'), { fromDate: '2026-12-17', toDate: '2026-12-17' });
  assert.throws(() => dateRange('2026-12-18', '2026-12-17'));
  assert.throws(() => dateRange('2026-02-31', '2026-03-04'));
});
test('IPD client sends real admission operations and does not retry failed writes', async () => {
  const calls = []; globalThis.__ipdCalls = calls;
  const transport = `export async function authenticatedRequest(path, options) { globalThis.__ipdCalls.push({path,options}); if(path.endsWith('/conflict/bed')) throw new Error('Bed unavailable'); return []; }`;
  const source = (await readFile(new URL('../src/services/ipdService.js', import.meta.url), 'utf8')).replace("'./authService.js'", JSON.stringify(`data:text/javascript;base64,${Buffer.from(transport).toString('base64')}`));
  const { ipdService: api } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  await api.allocate('admission', 'bed'); await api.transfer('admission', 'new', ' Test '); await api.discharge('admission');
  assert.deepEqual(calls[0], { path: '/ipd/admissions/admission/bed', options: { method: 'POST', body: { bedId: 'bed' } } });
  assert.deepEqual(calls[1].options.body, { newBedId: 'new', reason: 'Test' });
  assert.equal(calls[2].path, '/ipd/admissions/admission/discharge');
  const count = calls.length; await assert.rejects(api.allocate('conflict', 'bed')); assert.equal(calls.length, count + 1);
});
test('emergency uses persisted triage, treatment and outcome endpoints', async () => {
  const calls = []; globalThis.__emergencyCalls = calls;
  const transport = `export async function authenticatedRequest(path, options) { globalThis.__emergencyCalls.push({path,options}); return []; }`;
  const source = (await readFile(new URL('../src/services/emergencyService.js', import.meta.url), 'utf8')).replace("'./authService.js'", JSON.stringify(`data:text/javascript;base64,${Buffer.from(transport).toString('base64')}`));
  const { emergencyService: api } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  await api.triage('visit', { priority: 'URGENT' }); await api.startTreatment('visit'); await api.disposition('visit', 'DISCHARGED'); await api.escalate('visit', ' Review ');
  assert.equal(calls[0].path, '/emergency/visits/visit/triage');
  assert.equal(calls[1].path, '/emergency/visits/visit/start-treatment');
  assert.deepEqual(calls[2].options.body, { disposition: 'DISCHARGED' });
  assert.deepEqual(calls[3].options.body, { reason: 'Review' });
});
test('attendance records the authenticated account without accepting a target user or forged times', async () => {
  const calls = []; globalThis.__attendanceCalls = calls;
  const transport = `export async function authenticatedRequest(path, options) { globalThis.__attendanceCalls.push({path,options}); return []; }`;
  const source = (await readFile(new URL('../src/services/attendanceService.js', import.meta.url), 'utf8')).replace("'./authService.js'", JSON.stringify(`data:text/javascript;base64,${Buffer.from(transport).toString('base64')}`));
  const { attendanceService: api } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  await api.clockIn('other-user'); await api.clockOut('other-user'); await api.list({ fromDate: '2026-12-17', toDate: '2026-12-17', branchId: '' });
  assert.deepEqual(calls[0], { path: '/attendance/clock-in', options: { method: 'POST', body: {} } });
  assert.deepEqual(calls[1], { path: '/attendance/clock-out', options: { method: 'POST' } });
  assert.equal(calls[2].path, '/attendance?fromDate=2026-12-17&toDate=2026-12-17');
});
