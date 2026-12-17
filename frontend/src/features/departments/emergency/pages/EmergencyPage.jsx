import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../../context/AuthContext.jsx';
import { emergencyService } from '../../../../services/emergencyService.js';
import { ActionDialog, BranchField, LoadState, PatientPicker, useBranches } from '../../../operations/OperationsShared.jsx';
import { dispositions, instant, label, personName, priorities, terminalVisits, triagePayload } from '../../../operations/operationsData.js';
import SchedulingDialog from '../../../scheduling/components/SchedulingDialog.jsx';

function Intake({ branches, defaultBranch, saved, onClose }) {
  const { user } = useAuth();
  const [patient, setPatient] = useState(null);
  const [branchId, setBranchId] = useState(user.branchId || defaultBranch);
  const [chiefComplaint, setComplaint] = useState('');
  const [priority, setPriority] = useState('NORMAL');
  const [notes, setNotes] = useState('');
  return <ActionDialog title="Register emergency visit" onClose={onClose} disabled={!patient} submitLabel="Register visit" onSubmit={async () => {
    if (!patient || !chiefComplaint.trim()) throw new Error('Select patient and enter the presenting complaint.');
    await emergencyService.create({ patientId: patient.id, chiefComplaint: chiefComplaint.trim(), priority, ...(branchId ? { branchId } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}) });
    saved('Emergency visit registered. Record triage before starting treatment.');
  }}>
    <PatientPicker selected={patient} onSelect={next => { setPatient(next); if (!user.branchId && next.branchId) setBranchId(next.branchId); }} />
    {!user.branchId && <p>Leave branch unselected for a hospital-wide visit.</p>}<BranchField branches={branches} value={branchId} onChange={setBranchId} />
    <label className="scheduling-field">Presenting complaint<textarea required maxLength={512} value={chiefComplaint} onChange={event => setComplaint(event.target.value)} /></label>
    <label className="scheduling-field">Arrival priority<select value={priority} onChange={event => setPriority(event.target.value)}>{priorities.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label>
    <label className="scheduling-field">Notes<textarea maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
  </ActionDialog>;
}

function TriageEditor({ visit, saved, onClose }) {
  const [form, setForm] = useState({ priority: visit.priority, temperature: '', heartRate: '', respiratoryRate: '', systolicBp: '', diastolicBp: '', oxygenSaturation: '', painScore: '', consciousness: '', notes: '' });
  const change = event => setForm(previous => ({ ...previous, [event.target.name]: event.target.value }));
  return <ActionDialog title="Record triage assessment" onClose={onClose} submitLabel="Save triage" onSubmit={async () => { await emergencyService.triage(visit.id, triagePayload(form)); saved('Triage assessment saved.'); }}>
    <p>{personName(visit.patient)} · {visit.chiefComplaint}</p><p>Enter a new assessment. Blank measurements remain unrecorded.</p>
    <label className="scheduling-field">Triage priority<select name="priority" value={form.priority} onChange={change}>{priorities.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label>
    <div className="scheduling-form-grid">{[['temperature', 'Temperature (°C)', 30, 45, '.1'], ['heartRate', 'Heart rate (bpm)', 1, 300, '1'], ['respiratoryRate', 'Respiratory rate (/min)', 1, 100, '1'], ['systolicBp', 'Systolic BP (mmHg)', 50, 300, '1'], ['diastolicBp', 'Diastolic BP (mmHg)', 30, 200, '1'], ['oxygenSaturation', 'Oxygen saturation (%)', 0, 100, '1'], ['painScore', 'Pain score (0–10)', 0, 10, '1']].map(([key, title, min, max, step]) => <label className="scheduling-field" key={key}>{title}<input type="number" name={key} value={form[key]} min={min} max={max} step={step} onChange={change} /></label>)}</div>
    <label className="scheduling-field">Consciousness<input name="consciousness" maxLength={128} value={form.consciousness} onChange={change} /></label><label className="scheduling-field">Assessment notes<textarea name="notes" maxLength={2000} value={form.notes} onChange={change} /></label>
  </ActionDialog>;
}

function VisitAction({ action, saved, onClose }) {
  const { visit, kind } = action;
  const [disposition, setDisposition] = useState('DISCHARGED');
  const [reason, setReason] = useState('');
  return <ActionDialog title={kind === 'start' ? 'Start treatment' : kind === 'close' ? 'Record emergency outcome' : kind === 'escalate' ? 'Escalate triage' : 'Cancel emergency visit'} onClose={onClose} submitLabel="Confirm action" onSubmit={async () => {
    if (kind === 'start') await emergencyService.startTreatment(visit.id);
    if (kind === 'close') await emergencyService.disposition(visit.id, disposition);
    if (kind === 'cancel') await emergencyService.cancel(visit.id);
    if (kind === 'escalate') { if (!reason.trim()) throw new Error('Enter the escalation reason.'); await emergencyService.escalate(visit.id, reason); }
    saved('Emergency visit updated.');
  }}>
    <p>{personName(visit.patient)} · {visit.chiefComplaint}</p>
    {kind === 'close' && <><label className="scheduling-field">Outcome<select value={disposition} onChange={event => setDisposition(event.target.value)}>{dispositions.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label><p className="operations-warning">This closes the emergency visit. Recording “Admitted” does not allocate an inpatient bed. Create the admission separately in Bed management.</p></>}
    {kind === 'escalate' && <><p>This flags the latest triage assessment and creates an internal escalation notification. It does not change the recorded priority; record a new triage assessment if the clinical priority has changed.</p><label className="scheduling-field">Escalation reason<textarea required maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} /></label></>}
    {kind === 'cancel' && <p>The visit will be closed as cancelled and retained in history.</p>}
  </ActionDialog>;
}

function VisitDetails({ id, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => { let active = true; setData(null); setError(''); Promise.all([emergencyService.get(id), emergencyService.history(id)]).then(([visit, history]) => { if (active) setData({ visit, history }); }).catch(error => { if (active) setError(error.message); }); return () => { active = false; }; }, [id, revision]);
  return <SchedulingDialog title="Emergency visit details" busy={false} onClose={onClose}>{error ? <p role="alert">{error} <button onClick={() => setRevision(value => value + 1)}>Retry details</button></p> : !data ? <p role="status">Loading visit…</p> : <>
    <h3>{personName(data.visit.patient)}</h3><p>{data.visit.chiefComplaint}</p><p>{label(data.visit.status)} · {label(data.visit.priority)}</p><p>Arrival: {instant(data.visit.arrivalAt)} IST</p><p>Notes: {data.visit.notes || 'Not recorded'}</p>
    <h3>Triage history</h3>{!data.history.records.length && <p>No assessments recorded.</p>}{data.history.records.map(record => <article className="operations-card" key={record.id}><h4>{label(record.priority)} · {instant(record.assessedAt)} IST</h4><p>Assessed by {personName(record.assessedBy)}</p><p>Temperature: {record.temperature ?? '—'} °C · Heart rate: {record.heartRate ?? '—'} bpm · Respiratory rate: {record.respiratoryRate ?? '—'}/min</p><p>BP: {record.systolicBp ?? '—'}/{record.diastolicBp ?? '—'} mmHg · SpO₂: {record.oxygenSaturation ?? '—'}% · Pain: {record.painScore ?? '—'}/10</p><p>Consciousness: {record.consciousness || 'Not recorded'}</p><p>{record.notes || 'No assessment notes'}</p>{record.escalatedAt && <p className="operations-warning">Escalated: {record.escalationReason}</p>}</article>)}
  </>}</SchedulingDialog>;
}

export default function EmergencyPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const canManage = user.permissions.includes('emergency:manage');
  const canReadPatients = user.permissions.includes('patients:read');
  const lookups = useBranches();
  const [branchId, setBranchId] = useState(user.branchId || '');
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [priority, setPriority] = useState('');
  const [scope, setScope] = useState('active');
  const [intake, setIntake] = useState(false);
  const [triage, setTriage] = useState(null);
  const [action, setAction] = useState(null);
  const [details, setDetails] = useState(null);
  const refresh = () => setRevision(value => value + 1);
  const saved = message => { setNotice(message); setScope('active'); setPriority(''); setSearch(''); refresh(); };
  useEffect(() => { if (location.state?.openIntake && canManage && canReadPatients) { setIntake(true); navigate(location.pathname, { replace: true, state: null }); } }, [location.state, location.pathname, canManage, canReadPatients, navigate]);
  useEffect(() => { let active = true; setLoading(true); setError(''); emergencyService.list({ branchId }).then(data => { if (!Array.isArray(data)) throw new Error('Invalid emergency response.'); if (active) setRecords(data); }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [branchId, revision]);
  const active = records.filter(record => !terminalVisits.includes(record.status));
  const visible = records.filter(record => (scope === 'all' || (scope === 'active') === !terminalVisits.includes(record.status)) && (!priority || record.priority === priority) && `${personName(record.patient)} ${record.chiefComplaint} ${record.id}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="connected-operations"><header className="patient-page-header"><div><h1>Emergency</h1><p>Register visits, record triage and track treatment outcomes.</p></div>{canManage && <button className="primary-action" disabled={!canReadPatients || loading || !!error} onClick={() => setIntake(true)}>Register emergency visit</button>}</header>
    {notice && <p role="status">{notice}</p>}{lookups.error && <p role="alert">{lookups.error} <button onClick={lookups.retry}>Retry branches</button></p>}
    {canManage && !canReadPatients && <p>Patient search permission is required to register a visit.</p>}
    <div className="operations-toolbar"><BranchField branches={lookups.branches} value={branchId} onChange={setBranchId} /><label className="scheduling-field">Search visits<input value={search} onChange={event => setSearch(event.target.value)} /></label><label className="scheduling-field">Priority<select value={priority} onChange={event => setPriority(event.target.value)}><option value="">All priorities</option>{priorities.map(value => <option value={value} key={value}>{label(value)}</option>)}</select></label><label className="scheduling-field">Visit list<select value={scope} onChange={event => setScope(event.target.value)}><option value="active">Active visits</option><option value="closed">Closed visits</option><option value="all">All visits</option></select></label><button className="secondary-action" onClick={refresh} disabled={loading}>Refresh visits</button></div>
    <LoadState loading={loading} error={error} retry={refresh}><div className="operations-summary"><span>Active: {active.length}</span><span>Awaiting triage: {active.filter(record => record.status === 'ARRIVED').length}</span><span>In treatment: {active.filter(record => record.status === 'IN_TREATMENT').length}</span><span>Emergency priority: {active.filter(record => record.priority === 'EMERGENCY').length}</span></div>
      {!visible.length && <p>No emergency visits match.</p>}<div className="operations-grid">{visible.map(visit => <article className="operations-card" key={visit.id}><h3>{personName(visit.patient)}</h3><span className={`operations-badge ${visit.priority}`}>{label(visit.priority)}</span><p>{visit.chiefComplaint}</p><p>{label(visit.status)} · {visit.branch?.name || 'Hospital-wide'}</p><p>Arrival: {instant(visit.arrivalAt)} IST</p>{visit.latestTriage?.escalatedAt && <p className="operations-warning">Escalated: {visit.latestTriage.escalationReason}</p>}
        <div className="operations-actions"><button className="secondary-action" onClick={() => setDetails(visit.id)}>View assessments</button>{canManage && <>
          {['ARRIVED', 'TRIAGED'].includes(visit.status) && <><button className="secondary-action" onClick={() => setTriage(visit)}>Record triage</button><button className="secondary-action" onClick={() => setAction({ visit, kind: 'cancel' })}>Cancel visit</button></>}
          {visit.status === 'TRIAGED' && <button className="primary-action" onClick={() => setAction({ visit, kind: 'start' })}>Start treatment</button>}
          {visit.status === 'IN_TREATMENT' && <button className="primary-action" onClick={() => setAction({ visit, kind: 'close' })}>Record outcome</button>}
          {!terminalVisits.includes(visit.status) && visit.latestTriage && !visit.latestTriage.escalatedAt && <button className="secondary-action" onClick={() => setAction({ visit, kind: 'escalate' })}>Escalate triage</button>}
        </>}</div></article>)}</div>
    </LoadState>
    {intake && <Intake branches={lookups.branches} defaultBranch={branchId} saved={saved} onClose={() => setIntake(false)} />}{triage && <TriageEditor visit={triage} saved={saved} onClose={() => setTriage(null)} />}{action && <VisitAction action={action} saved={saved} onClose={() => setAction(null)} />}{details && <VisitDetails id={details} onClose={() => setDetails(null)} />}
  </div>;
}
