import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { actionsForEntry, eligibleAppointments, orderQueue, queueActions, queueWindow } from '../src/features/departments/opd/opdData.js';

test('OPD uses UTC appointment days including early morning IST appointments', () => {
  assert.deepEqual(queueWindow('2026-12-19'), { startAt: '2026-12-19T00:00:00.000Z', endAt: '2026-12-20T00:00:00.000Z' });
  assert.throws(() => queueWindow('2026-02-31'));
  const appointments = [
    { id: 'early', status: 'SCHEDULED', startAt: '2026-12-19T01:00:00+05:30' },
    { id: 'day', status: 'SCHEDULED', startAt: '2026-12-19T08:00:00+05:30' },
    { id: 'previous-crossing', status: 'SCHEDULED', startAt: '2026-12-18T23:30:00Z' },
  ];
  assert.deepEqual(eligibleAppointments(appointments, [], '2026-12-19').map(a => a.id), ['day']);
  assert.deepEqual(eligibleAppointments(appointments, [], '2026-12-18').map(a => a.id), ['early', 'previous-crossing']);
});
test('check-in excludes closed appointments and existing tokens while allowing cancelled-token re-check-in', () => {
  const appointments = ['new', 'waiting', 'completed-token', 'cancelled-token'].map(id => ({ id, status: 'SCHEDULED', startAt: '2026-12-19T10:00:00Z' }));
  appointments.push({ id: 'closed', status: 'COMPLETED', startAt: '2026-12-19T10:00:00Z' });
  const entries = [{ appointmentId: 'waiting', status: 'WAITING' }, { appointmentId: 'completed-token', status: 'COMPLETED' }, { appointmentId: 'cancelled-token', status: 'CANCELLED' }];
  assert.deepEqual(eligibleAppointments(appointments, entries, '2026-12-19').map(a => a.id), ['new', 'cancelled-token']);
});
test('urgent tokens come first without changing the input and terminal visits have no write actions', () => {
  const entries = [{ id: 'normal', tokenNumber: 1, priority: 'NORMAL' }, { id: 'urgent2', tokenNumber: 9, priority: 'URGENT' }, { id: 'urgent1', tokenNumber: 2, priority: 'URGENT' }];
  assert.deepEqual(orderQueue(entries).map(e => e.id), ['urgent1', 'urgent2', 'normal']);
  assert.equal(entries[0].id, 'normal');
  assert.deepEqual(queueActions.COMPLETED, []);
  assert.deepEqual(queueActions.CANCELLED, []);
  assert.deepEqual(queueActions.NO_SHOW, []);
  assert.equal(queueActions.WAITING.includes('complete'), false);
  assert.equal(queueActions.IN_CONSULTATION.includes('cancel'), false);
});
test('stale queue visits can be cancelled without completing a closed or rescheduled appointment', () => {
  const entry = { status: 'IN_CONSULTATION', queueDate: '2026-12-19', appointment: { status: 'CANCELLED', startAt: '2026-12-19T10:00:00Z' } };
  assert.deepEqual(actionsForEntry(entry), ['cancel']);
  entry.appointment = { status: 'SCHEDULED', startAt: '2026-12-20T10:00:00Z' };
  assert.deepEqual(actionsForEntry(entry), ['cancel']);
  entry.appointment.startAt = '2026-12-19T10:00:00Z';
  assert.deepEqual(actionsForEntry(entry), ['complete', 'noShow']);
});
test('OPD client uses actual lifecycle endpoints and propagates conflicts without retrying', async () => {
  const calls = []; globalThis.__opdCalls = calls;
  const transport = `export async function authenticatedRequest(path, options) { globalThis.__opdCalls.push({path,options}); if(path.endsWith('/conflict/call'))throw new Error('Queue changed'); return []; }`;
  const source = (await readFile(new URL('../src/services/opdService.js', import.meta.url), 'utf8')).replace("'./authService.js'", JSON.stringify(`data:text/javascript;base64,${Buffer.from(transport).toString('base64')}`));
  const { opdService: api } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  await api.checkIn('appointment'); await api.call('queue'); await api.start('queue'); await api.complete('queue'); await api.noShow('queue'); await api.cancel('queue'); await api.priority('queue', 'URGENT');
  assert.deepEqual(calls[0], { path: '/opd/queue/check-in', options: { method: 'POST', body: { appointmentId: 'appointment' } } });
  assert.deepEqual(calls.slice(1, 6).map(call => call.path), ['call', 'start', 'complete', 'no-show', 'cancel'].map(action => `/opd/queue/queue/${action}`));
  assert.deepEqual(calls[6].options, { method: 'PATCH', body: { priority: 'URGENT' } });
  const count = calls.length; await assert.rejects(api.call('conflict')); assert.equal(calls.length, count + 1);
});
