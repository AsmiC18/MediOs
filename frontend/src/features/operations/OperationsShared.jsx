import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { staffService } from '../../services/staffService.js';
import { patientCrmService } from '../../services/patientCrmService.js';
import SchedulingDialog from '../scheduling/components/SchedulingDialog.jsx';
import { personName } from './operationsData.js';
import '../scheduling/scheduling.css';
import './operations.css';

export function useBranches() {
  const { user } = useAuth();
  const [branches, setBranches] = useState([]);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(false);
  const allowed = user.permissions.includes('branches:read');
  useEffect(() => {
    let active = true;
    if (!allowed || user.branchId) return;
    setLoading(true); setError('');
    staffService.branches().then(result => {
      if (!Array.isArray(result)) throw new Error('Invalid branch list.');
      if (active) setBranches(result);
    }).catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [allowed, user.branchId, revision]);
  return { branches, error, loading, retry: () => setRevision(value => value + 1) };
}

export function BranchField({ branches, value, onChange, required = false }) {
  const { user } = useAuth();
  if (user.branchId) return <p>Using your assigned branch.</p>;
  return <label className="scheduling-field">Branch<select required={required} value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{required ? 'Select branch' : 'All permitted branches'}</option>
    {value && !branches.some(branch => branch.id === value) && <option value={value}>Selected branch</option>}
    {branches.filter(branch => branch.isActive !== false || branch.id === value).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
  </select></label>;
}

export function PatientPicker({ selected, onSelect, disabled = false }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (query === null) return;
    let active = true; setLoading(true); setError(''); setResult(null);
    patientCrmService.list({ search: query.search, limit: 20 }).then(data => { if (active) setResult(data); })
      .catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query]);
  return <section className="operations-picker"><label className="scheduling-field">Find patient<input value={search} disabled={disabled} placeholder="Name or phone" onChange={event => setSearch(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); setQuery({ search }); } }} /></label>
    <button className="secondary-action" type="button" disabled={disabled || loading} onClick={() => setQuery({ search })}>Search patients</button>
    {loading && <p role="status">Searching patients…</p>}{error && <p role="alert">{error}</p>}
    <div className="scheduling-patient-results">{result?.data.map(patient => <button type="button" className="secondary-action" disabled={disabled} key={patient.id} aria-pressed={selected?.id === patient.id} onClick={() => onSelect(patient)}>{personName(patient)} · {patient.phone}</button>)}</div>
    {result && !result.data.length && <p>No matches. Register the patient from Patients first.</p>}
    {result?.meta.total > result?.data.length && <p>First 20 matches shown. Refine your search.</p>}
    <p>{selected ? `Selected: ${personName(selected)}` : 'Select a registered patient.'}</p>
  </section>;
}

export function ActionDialog({ title, onClose, onSubmit, children, submitLabel = 'Save', disabled = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <SchedulingDialog title={title} busy={busy} onClose={onClose}>
    {error && <p className="scheduling-error" role="alert">{error}</p>}
    <form onSubmit={async event => {
      event.preventDefault(); if (busy) return; setBusy(true); setError('');
      try { await onSubmit(); onClose(); } catch (error) { setError(error.message || 'Unable to save. Refresh records before retrying if the connection was interrupted.'); } finally { setBusy(false); }
    }}><fieldset className="scheduling-fieldset" disabled={busy}>{children}<div className="scheduling-dialog-actions"><button type="button" className="secondary-action" onClick={onClose}>Cancel</button><button className="primary-action" disabled={disabled}>{busy ? 'Saving…' : submitLabel}</button></div></fieldset></form>
  </SchedulingDialog>;
}

export function LoadState({ loading, error, retry, children }) {
  if (loading) return <p role="status">Loading records…</p>;
  if (error) return <div role="alert" className="scheduling-error">{error} <button className="secondary-action" onClick={retry}>Retry records</button></div>;
  return children;
}
