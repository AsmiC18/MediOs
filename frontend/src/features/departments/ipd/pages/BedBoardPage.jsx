import { useEffect, useState } from 'react';
import { useAuth } from '../../../../context/AuthContext.jsx';
import { ipdService } from '../../../../services/ipdService.js';
import { ActionDialog, BranchField, LoadState, PatientPicker, useBranches } from '../../../operations/OperationsShared.jsx';
import { availableBeds, bedLabel, bedStatuses, bedTypes, instant, label, personName } from '../../../operations/operationsData.js';
import SchedulingDialog from '../../../scheduling/components/SchedulingDialog.jsx';

function BedEditor({ bed, defaultBranch, branches, saved, onClose }) {
  const [form, setForm] = useState(bed || { branchId: defaultBranch, wardName: '', roomNumber: '', bedNumber: '', bedType: 'GENERAL', notes: '' });
  const change = event => setForm(previous => ({ ...previous, [event.target.name]: event.target.value }));
  return <ActionDialog title={bed ? 'Edit bed' : 'Add bed'} onClose={onClose} onSubmit={async () => {
    const body = Object.fromEntries(['wardName', 'roomNumber', 'bedNumber', 'bedType', 'notes'].map(key => [key, (form[key] || '').trim()]));
    if (!body.wardName || !body.roomNumber || !body.bedNumber) throw new Error('Ward, room and bed number are required.');
    if (!bed && !form.branchId) throw new Error('Select a branch.');
    if (bed) await ipdService.updateBed(bed.id, body); else await ipdService.createBed({ ...body, branchId: form.branchId });
    saved('Bed saved.', form.branchId);
  }}>
    {!bed && <BranchField required branches={branches} value={form.branchId} onChange={branchId => setForm(previous => ({ ...previous, branchId }))} />}
    <div className="scheduling-form-grid">{[['wardName', 'Ward'], ['roomNumber', 'Room number'], ['bedNumber', 'Bed number']].map(([key, title]) => <label className="scheduling-field" key={key}>{title}<input name={key} value={form[key]} required onChange={change} /></label>)}
      <label className="scheduling-field">Bed type<select name="bedType" value={form.bedType} onChange={change}>{bedTypes.map(type => <option key={type} value={type}>{label(type)}</option>)}</select></label>
    </div><label className="scheduling-field">Notes<textarea name="notes" value={form.notes || ''} onChange={change} /></label>
  </ActionDialog>;
}

function AdmissionEditor({ defaultBranch, branches, beds, saved, onClose }) {
  const { user } = useAuth();
  const [patient, setPatient] = useState(null);
  const [branchId, setBranchId] = useState(user.branchId || defaultBranch);
  const [bedId, setBedId] = useState('');
  const [reason, setReason] = useState('');
  const [options, setOptions] = useState(beds);
  const [loadingBeds, setLoadingBeds] = useState(true);
  const [bedError, setBedError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true; setLoadingBeds(true); setBedError(''); setOptions([]);
    ipdService.beds({ branchId }).then(data => { if (!Array.isArray(data)) throw new Error('Invalid bed options.'); if (active) setOptions(data); })
      .catch(error => { if (active) setBedError(error.message); }).finally(() => { if (active) setLoadingBeds(false); });
    return () => { active = false; };
  }, [branchId, revision]);
  return <ActionDialog title="Admit patient" disabled={!patient || !branchId || loadingBeds || !!bedError} onClose={onClose} submitLabel="Create admission" onSubmit={async () => {
    if (!patient || !branchId) throw new Error('Select patient and branch.');
    if (bedId && !availableBeds(options, branchId).some(bed => bed.id === bedId)) throw new Error('Select an available bed in this branch.');
    await ipdService.createAdmission({ patientId: patient.id, branchId, ...(bedId ? { bedId } : {}), ...(reason.trim() ? { reason: reason.trim() } : {}) });
    saved('Patient admitted.', branchId);
  }}>
    <PatientPicker selected={patient} onSelect={next => { setPatient(next); if (!user.branchId && next.branchId) { setBranchId(next.branchId); setBedId(''); } }} />
    <BranchField required branches={branches} value={branchId} onChange={value => { setBranchId(value); setBedId(''); }} />
    {loadingBeds && <p role="status">Loading available beds…</p>}{bedError && <p role="alert">{bedError} <button type="button" onClick={() => setRevision(value => value + 1)}>Retry bed options</button></p>}
    <label className="scheduling-field">Initial bed<select disabled={loadingBeds || !!bedError} value={bedId} onChange={event => setBedId(event.target.value)}><option value="">Allocate later</option>{availableBeds(options, branchId).map(bed => <option key={bed.id} value={bed.id}>{bedLabel(bed)}</option>)}</select></label>
    <label className="scheduling-field">Admission reason<textarea value={reason} onChange={event => setReason(event.target.value)} /></label>
    <p>Bed availability is checked again when saving. A patient can have only one active admission.</p>
  </ActionDialog>;
}

function AdmissionAction({ action, beds, saved, onClose }) {
  const { admission, kind } = action;
  const [bedId, setBedId] = useState('');
  const [reason, setReason] = useState('');
  const assignment = kind === 'allocate' || kind === 'transfer';
  return <ActionDialog title={`${label(kind)} admission`} onClose={onClose} disabled={assignment && !bedId} submitLabel={`Confirm ${kind}`} onSubmit={async () => {
    if (assignment && !availableBeds(beds, admission.branchId).some(bed => bed.id === bedId)) throw new Error('Choose an available bed in the admission branch.');
    if (kind === 'allocate') await ipdService.allocate(admission.id, bedId);
    if (kind === 'transfer') await ipdService.transfer(admission.id, bedId, reason);
    if (kind === 'discharge') await ipdService.discharge(admission.id);
    if (kind === 'cancel') await ipdService.cancel(admission.id);
    saved(`Admission ${kind === 'discharge' ? 'discharged' : kind === 'cancel' ? 'cancelled' : 'updated'}.`);
  }}>
    <p>{personName(admission.patient)} · {admission.admissionNumber}</p><p>Current bed: {bedLabel(admission.currentBed)}</p>
    {assignment ? <><label className="scheduling-field">Available bed<select required value={bedId} onChange={event => setBedId(event.target.value)}><option value="">Select bed</option>{availableBeds(beds, admission.branchId).map(bed => <option key={bed.id} value={bed.id}>{bedLabel(bed)}</option>)}</select></label>
      {kind === 'transfer' && <label className="scheduling-field">Transfer reason<input value={reason} onChange={event => setReason(event.target.value)} /></label>}</>
      : <p className="operations-warning">This closes the active admission and releases its bed. The admission and bed history remain available.</p>}
  </ActionDialog>;
}

function AdmissionDetails({ id, onClose }) {
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => { let active = true; setRecord(null); setError(''); ipdService.getAdmission(id).then(data => { if (active) setRecord(data); }).catch(error => { if (active) setError(error.message); }); return () => { active = false; }; }, [id, revision]);
  return <SchedulingDialog title="Admission details" onClose={onClose} busy={false}>
    {error ? <p role="alert">{error} <button onClick={() => setRevision(value => value + 1)}>Retry details</button></p> : !record ? <p role="status">Loading admission…</p> : <>
      <h3>{personName(record.patient)}</h3><p>{record.admissionNumber} · {label(record.status)}</p><p>Admitted: {instant(record.admissionDate)} IST</p><p>Reason: {record.reason || 'Not recorded'}</p><p>Discharged: {instant(record.dischargeDate)}</p>
      <h3>Bed history</h3>{record.bedHistory.length ? record.bedHistory.map(item => <p key={item.id}>{bedLabel(item.bed)} · {instant(item.assignedAt)} → {item.releasedAt ? instant(item.releasedAt) : 'Current'} · {item.reason || ''}</p>) : <p>No bed allocated yet.</p>}
    </>}
  </SchedulingDialog>;
}

export default function BedBoardPage() {
  const { user } = useAuth();
  const canManage = user.permissions.includes('ipd:manage');
  const canReadPatients = user.permissions.includes('patients:read');
  const lookups = useBranches();
  const [branchId, setBranchId] = useState(user.branchId || '');
  const [beds, setBeds] = useState([]);
  const [admissions, setAdmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [admissionStatus, setAdmissionStatus] = useState('ADMITTED');
  const [editor, setEditor] = useState(null);
  const [admit, setAdmit] = useState(false);
  const [action, setAction] = useState(null);
  const [details, setDetails] = useState(null);
  const [bedAction, setBedAction] = useState(null);
  const refresh = () => setRevision(value => value + 1);
  const saved = (message, targetBranch) => { setNotice(message); if (targetBranch) setBranchId(user.branchId || targetBranch); setSearch(''); setStatus(''); setAdmissionStatus(''); refresh(); };
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    Promise.all([ipdService.beds({ branchId }), ipdService.admissions({ branchId })]).then(([beds, admissions]) => {
      if (!Array.isArray(beds) || !Array.isArray(admissions)) throw new Error('Invalid bed board response.');
      if (active) { setBeds(beds); setAdmissions(admissions); }
    }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [branchId, revision]);
  const matches = value => value.toLowerCase().includes(search.trim().toLowerCase());
  const occupant = bed => admissions.find(a => a.status === 'ADMITTED' && a.currentBed?.id === bed.id);
  const visibleBeds = beds.filter(bed => (!status || bed.status === status) && matches(`${bedLabel(bed)} ${occupant(bed) ? personName(occupant(bed).patient) : ''}`));
  const visibleAdmissions = admissions.filter(a => (!admissionStatus || a.status === admissionStatus) && matches(`${personName(a.patient)} ${a.admissionNumber} ${bedLabel(a.currentBed)}`));
  return <div className="connected-operations"><header className="patient-page-header"><div><h1>Bed management</h1><p>Live bed availability, patient admissions and transfers.</p></div>{canManage && <div className="operations-actions"><button className="secondary-action" onClick={() => setEditor({ bed: null })}>Add bed</button><button className="primary-action" disabled={!canReadPatients || loading || !!error} onClick={() => setAdmit(true)}>Admit patient</button></div>}</header>
    {notice && <p role="status">{notice}</p>}{lookups.error && <p role="alert">Branch options: {lookups.error} <button onClick={lookups.retry}>Retry branches</button></p>}
    {canManage && !canReadPatients && <p>Patient search permission is needed to create admissions. Existing admissions can still be managed.</p>}
    <div className="operations-toolbar"><BranchField branches={lookups.branches} value={branchId} onChange={setBranchId} /><label className="scheduling-field">Search beds or patients<input value={search} onChange={event => setSearch(event.target.value)} /></label><label className="scheduling-field">Bed status<select value={status} onChange={event => setStatus(event.target.value)}><option value="">All bed statuses</option>{bedStatuses.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></label><button className="secondary-action" disabled={loading} onClick={refresh}>Refresh board</button></div>
    <LoadState loading={loading} error={error} retry={refresh}>
      <div className="operations-summary">{bedStatuses.map(value => <span key={value}>{label(value)}: <strong>{beds.filter(bed => bed.status === value).length}</strong></span>)}</div>
      <section><h2>Bed board</h2>{!visibleBeds.length && <p>No beds match. Add beds or change your filters.</p>}<div className="operations-grid">{visibleBeds.map(bed => {
        const admission = occupant(bed);
        return <article key={bed.id} className="operations-card"><h3>{bedLabel(bed)}</h3><span className={`operations-badge ${bed.status}`}>{label(bed.status)}</span><p>{label(bed.bedType)} · {bed.branch?.name}</p>{admission && <p>{personName(admission.patient)} · {admission.admissionNumber}</p>}
          {bed.status === 'OCCUPIED' && !admission && <p>Occupied; refresh to retrieve its current admission.</p>}
          {canManage && <div className="operations-actions"><button className="secondary-action" onClick={() => setEditor({ bed })}>Edit bed</button>{['AVAILABLE', 'MAINTENANCE'].includes(bed.status) && <button className="secondary-action" onClick={() => setBedAction({ bed, status: bed.status === 'AVAILABLE' ? 'MAINTENANCE' : 'AVAILABLE' })}>{bed.status === 'AVAILABLE' ? 'Mark maintenance' : 'Mark available'}</button>}</div>}
        </article>;
      })}</div></section>
      <section><h2>Admissions</h2><label className="scheduling-field">Admission status<select value={admissionStatus} onChange={event => setAdmissionStatus(event.target.value)}><option value="">All admissions</option>{['ADMITTED', 'DISCHARGED', 'CANCELLED'].map(value => <option value={value} key={value}>{label(value)}</option>)}</select></label>
        {!visibleAdmissions.length ? <p>No admissions match.</p> : <div className="operations-table-wrap"><table className="operations-table"><thead><tr><th>Patient / admission</th><th>Bed</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visibleAdmissions.map(admission => <tr key={admission.id}><td>{personName(admission.patient)}<br />{admission.admissionNumber}</td><td>{bedLabel(admission.currentBed)}</td><td>{label(admission.status)}</td><td><div className="operations-actions"><button className="secondary-action" onClick={() => setDetails(admission.id)}>View history</button>{canManage && admission.status === 'ADMITTED' && <><button className="secondary-action" onClick={() => setAction({ admission, kind: admission.currentBed ? 'transfer' : 'allocate' })}>{admission.currentBed ? 'Transfer' : 'Allocate bed'}</button><button className="secondary-action" onClick={() => setAction({ admission, kind: 'discharge' })}>Discharge</button><button className="secondary-action" onClick={() => setAction({ admission, kind: 'cancel' })}>Cancel admission</button></>}</div></td></tr>)}</tbody></table></div>}
      </section>
    </LoadState>
    {editor && <BedEditor {...editor} defaultBranch={branchId} branches={lookups.branches} saved={saved} onClose={() => setEditor(null)} />}
    {admit && <AdmissionEditor defaultBranch={branchId} branches={lookups.branches} beds={beds} saved={saved} onClose={() => setAdmit(false)} />}
    {action && <AdmissionAction action={action} beds={beds} saved={saved} onClose={() => setAction(null)} />}
    {details && <AdmissionDetails id={details} onClose={() => setDetails(null)} />}
    {bedAction && <ActionDialog title={`Mark bed ${label(bedAction.status).toLowerCase()}`} submitLabel="Confirm status change" onClose={() => setBedAction(null)} onSubmit={async () => { await ipdService.updateBed(bedAction.bed.id, { status: bedAction.status }); saved('Bed status updated.'); }}><p>{bedLabel(bedAction.bed)} will become {label(bedAction.status).toLowerCase()}.</p></ActionDialog>}
  </div>;
}
