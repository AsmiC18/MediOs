import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext.jsx';
import { attendanceService } from '../../../services/attendanceService.js';
import { ActionDialog, BranchField, LoadState, useBranches } from '../../operations/OperationsShared.jsx';
import { dateRange, instant, label, personName, utcDay } from '../../operations/operationsData.js';

export default function AttendanceDashboardPage() {
  const { user } = useAuth();
  const canManage = user.permissions.includes('attendance:manage');
  const lookups = useBranches();
  const [branchId, setBranchId] = useState(user.branchId || '');
  const [fromDate, setFrom] = useState(utcDay);
  const [toDate, setTo] = useState(utcDay);
  const [filters, setFilters] = useState(() => ({ fromDate: utcDay(), toDate: utcDay() }));
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [records, setRecords] = useState([]);
  const [mine, setMine] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterError, setFilterError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState(null);
  const refresh = () => setRevision(value => value + 1);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    const today = utcDay();
    Promise.all([attendanceService.list({ ...filters, branchId }), attendanceService.list({ userId: user.id, fromDate: today, toDate: today })]).then(([all, own]) => {
      if (!Array.isArray(all) || !Array.isArray(own)) throw new Error('Invalid attendance response.');
      if (active) { setRecords(all); setMine(own[0] || null); }
    }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters, branchId, revision, user.id]);
  // Refresh on returning to the page and at the UTC attendance-day boundary.
  useEffect(() => {
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    const timer = setTimeout(refresh, Date.parse(`${utcDay()}T00:00:00Z`) + 86400000 - Date.now() + 1000);
    document.addEventListener('visibilitychange', visible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
  }, [revision]);
  const visible = records.filter(record => (!status || record.status === status) && `${personName(record.user)} ${record.userId}`.toLowerCase().includes(search.toLowerCase()));
  const completed = visible.filter(record => record.clockIn && record.clockOut);
  const totalMinutes = completed.reduce((sum, record) => sum + Math.max(0, (new Date(record.clockOut) - new Date(record.clockIn)) / 60000), 0);
  return <div className="connected-operations"><header className="patient-page-header"><div><h1>Staff attendance</h1><p>Record your attendance and review saved staff attendance records.</p></div><button className="secondary-action" disabled={loading} onClick={refresh}>Refresh attendance</button></header>
    <p>Attendance dates follow the backend’s UTC day. Clock-in/out timestamps below are displayed in IST. One clock-in and clock-out are allowed per attendance day.</p>
    {notice && <p role="status">{notice}</p>}{lookups.error && <p role="alert">{lookups.error} <button onClick={lookups.retry}>Retry branches</button></p>}
    <section className="operations-card"><h2>My attendance</h2>{loading ? <p role="status">Checking attendance…</p> : error ? <p>Refresh successfully before recording attendance.</p> : <>
      <p>{mine?.clockOut ? `Clocked out at ${instant(mine.clockOut)} IST` : mine?.clockIn ? `Clocked in at ${instant(mine.clockIn)} IST` : 'Not clocked in for the current attendance day.'}</p>
      {canManage && !mine && <button className="primary-action" onClick={() => setAction('in')}>Clock in</button>}{canManage && mine?.clockIn && !mine.clockOut && <button className="primary-action" onClick={() => setAction('out')}>Clock out</button>}
      {mine?.clockOut && <p>Attendance completed for this day.</p>}{!canManage && <p>Your account has view-only attendance access.</p>}
    </>}</section>
    <form className="operations-toolbar" onSubmit={event => { event.preventDefault(); setFilterError(''); try { setFilters(dateRange(fromDate, toDate)); } catch (error) { setFilterError(error.message); } }}>
      <BranchField branches={lookups.branches} value={branchId} onChange={setBranchId} /><label className="scheduling-field">From attendance date<input type="date" required value={fromDate} onChange={event => setFrom(event.target.value)} /></label><label className="scheduling-field">To attendance date<input type="date" required value={toDate} onChange={event => setTo(event.target.value)} /></label><button className="secondary-action">Apply dates</button>
      <label className="scheduling-field">Search staff<input value={search} onChange={event => setSearch(event.target.value)} /></label><label className="scheduling-field">Status<select value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT'].map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label>
    </form>{filterError && <p role="alert">{filterError}</p>}
    <LoadState loading={loading} error={error} retry={refresh}>
      <div className="operations-summary"><span>Matching records: {visible.length}</span><span>Still clocked in: {visible.filter(record => record.clockIn && !record.clockOut).length}</span><span>Late arrivals: {visible.filter(record => record.status === 'LATE').length}</span><span>Recorded hours: {(totalMinutes / 60).toFixed(2)}</span></div>
      <p>Hours include completed attendance records only. Missing records are not automatically counted as absences.</p>
      {!visible.length ? <p>No attendance records match.</p> : <div className="operations-table-wrap"><table className="operations-table"><thead><tr><th>Staff</th><th>Branch</th><th>Attendance date (UTC)</th><th>Clock in (IST)</th><th>Clock out (IST)</th><th>Status</th><th>Late / early leave</th></tr></thead><tbody>{visible.map(record => <tr key={record.id}><td>{personName(record.user)}</td><td>{record.branch?.name || 'Hospital-wide'}</td><td>{record.date.slice(0, 10)}</td><td>{instant(record.clockIn)}</td><td>{instant(record.clockOut)}</td><td>{label(record.status)}</td><td>{record.lateMinutes} / {record.earlyLeaveMinutes} min</td></tr>)}</tbody></table></div>}
    </LoadState>
    {user.permissions.includes('roster:read') && <p><Link to="/staff/scheduling/roster">Manage staff shifts in Staff Roster</Link></p>}
    <p>Manual attendance corrections are not supported yet. Late and early-leave calculations use the configured work schedule.</p>
    {action && <ActionDialog title={action === 'in' ? 'Clock in' : 'Clock out'} submitLabel={action === 'in' ? 'Confirm clock in' : 'Confirm clock out'} onClose={() => setAction(null)} onSubmit={async () => { const result = action === 'in' ? await attendanceService.clockIn() : await attendanceService.clockOut(); setMine(result); setNotice(action === 'in' ? 'Clock-in saved.' : 'Clock-out saved.'); refresh(); }}><p>This records the current server time for your own account, {user.name}. You cannot clock attendance for another staff member.</p></ActionDialog>}
  </div>;
}
