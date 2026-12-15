import { useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext.jsx";
import { workforceService } from "../../../services/workforceService.js";
import { staffService } from "../../../services/staffService.js";
import { dateKey, dateLabel, shiftDate, timeLabel } from "../schedulingData.js";
import { defaultWorkforceRange, workforceQuery } from "../workforceData.js";
import WorkforceEditor from "./WorkforceEditor.jsx";
import SchedulingDialog from "./SchedulingDialog.jsx";
import "../scheduling.css";

export default function WorkforcePage({ kind }) {
  const roster=kind==="roster";
  const {user}=useAuth();
  const canManage=user.permissions.includes(roster ? "roster:manage" : "leave:manage");
  const canReadStaff=user.permissions.includes("users:read");
  const canReadBranches=user.permissions.includes("branches:read");
  const [range,setRange]=useState(defaultWorkforceRange);
  const [query,setQuery]=useState(range);
  const [branchId,setBranchId]=useState(user.branchId || "");
  const [branches,setBranches]=useState([]);
  const [context,setContext]=useState(null);
  const [lookupLoading,setLookupLoading]=useState(true);
  const [lookupError,setLookupError]=useState("");
  const [lookupRevision,setLookupRevision]=useState(0);
  const [rows,setRows]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [revision,setRevision]=useState(0);
  const [editor,setEditor]=useState(null);
  const [removal,setRemoval]=useState(null);
  const [busy,setBusy]=useState(false);
  const [actionError,setActionError]=useState("");
  useEffect(() => {
    let active=true;setLoading(true);setError("");
    Promise.resolve().then(() => workforceService.list(kind,workforceQuery(kind,{...query,branchId}))).then(data => {
      if (!active) return;
      if (!Array.isArray(data)) throw new Error("Invalid workforce list response.");
      setRows(data.filter(row => (row.branchId || "")===branchId));
    }).catch(error => {if(active)setError(error.message);}).finally(() => {if(active)setLoading(false);});
    return () => {active=false;};
  },[kind,query,branchId,revision]);
  useEffect(() => {
    let active=true;setLookupLoading(true);setLookupError("");setContext(null);
    Promise.allSettled([canReadBranches ? staffService.branches() : Promise.resolve([]),roster ? workforceService.context(branchId) : Promise.resolve(null)]).then(([branchResult,contextResult]) => {
      if (!active) return;
      const branchOk=branchResult.status==="fulfilled" && Array.isArray(branchResult.value);
      const contextOk=contextResult.status==="fulfilled" && (!roster || !!contextResult.value?.timezone);
      setBranches(branchOk ? branchResult.value : []);setContext(contextOk ? contextResult.value : null);
      if(!branchOk || !contextOk)setLookupError("Branch options or roster timezone could not be loaded. Retry before changing shifts.");
      setLookupLoading(false);
    });
    return () => {active=false;};
  },[branchId,roster,canReadBranches,lookupRevision]);
  const saved=(record) => {
    const from=roster ? record.date.slice(0,10) : dateKey(record.startAt);
    const next={from,to:shiftDate(from,6),status:""};setRange(next);setQuery(next);
    setNotice(roster ? "Roster shift saved." : "Active leave saved.");setRevision(value => value+1);
  };
  return <section className="connected-scheduling workforce-page">
    <header className="patient-page-header"><div><h1>{roster ? "Staff Roster" : "Staff Leave"}</h1><p>{roster ? "Assign daily shifts to staff and linked doctor resources." : "Manage active leave used for linked-provider availability."}</p></div>
      {canManage && <button className="primary-action" disabled={!canReadStaff || lookupLoading || (roster && !context)} onClick={() => setEditor({record:null})}>{roster ? "Add roster shift" : "Add staff leave"}</button>}
    </header>
    <p className="scheduling-note">{roster ? `Shift timezone: ${context?.timezone || "loading/unavailable"}. ${context?.workStartTime ? `Working hours: ${context.workStartTime}–${context.workEndTime}.` : ""}` : "Leave times are displayed and entered in IST (UTC+05:30). There is no approval workflow; recording leave activates it immediately."}</p>
    <p className="scheduling-note">Availability changes affect future booking checks. Review existing appointments separately.</p>
    {canManage && !canReadStaff && <p className="scheduling-note">Adding records requires users:read to select a staff account.</p>}
    {notice && <p className="scheduling-notice" role="status">{notice}</p>}
    {lookupError && <p className="scheduling-error" role="alert">{lookupError} <button className="secondary-action" disabled={lookupLoading} onClick={() => setLookupRevision(value => value+1)}>Retry workforce options</button></p>}
    <form className="scheduling-toolbar" onSubmit={event => {event.preventDefault();setQuery({...range});}}>
      <label className="scheduling-field">From date<input type="date" value={range.from} onChange={event => setRange(previous => ({...previous,from:event.target.value}))} required /></label>
      <label className="scheduling-field">To date<input type="date" value={range.to} onChange={event => setRange(previous => ({...previous,to:event.target.value}))} required /></label>
      {!user.branchId && canReadBranches && <label className="scheduling-field">Workforce branch<select aria-label="Workforce branch" value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">Hospital-wide records</option>{branches.map(branch => <option value={branch.id} key={branch.id}>{branch.name}</option>)}</select></label>}
      {!roster && <label className="scheduling-field">Leave status<select aria-label="Leave status" value={range.status} onChange={event => setRange(previous => ({...previous,status:event.target.value}))}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="CANCELLED">Cancelled</option></select></label>}
      <button className="secondary-action">Apply workforce filters</button><button type="button" className="secondary-action" disabled={loading} onClick={() => {setRevision(value => value+1);setLookupRevision(value => value+1);}}>Refresh workforce</button>
    </form>
    <section className="scheduling-calendar" aria-busy={loading}>
      {loading ? <p className="scheduling-state" role="status">Loading {roster ? "roster shifts" : "staff leave"}...</p> : error ? <div className="scheduling-state" role="alert"><p>{error}</p><button className="secondary-action" onClick={() => setRevision(value => value+1)}>Retry workforce list</button></div> : <>
        <div className="scheduling-calendar-heading"><h2>{roster ? "Roster shifts" : "Leave records"}</h2><span>{rows.length} records</span></div>
        {!rows.length ? <p className="scheduling-state">No {roster ? "roster shifts" : "leave records"} for this branch and date range.</p> : <div className="scheduling-grid-scroll"><table className="workforce-table"><thead><tr><th scope="col">Staff</th><th scope="col">{roster ? "Date" : "Start (IST)"}</th><th scope="col">{roster ? `Shift (${context?.timezone || "timezone unavailable"})` : "End (IST)"}</th><th scope="col">{roster ? "Notes" : "Reason / status"}</th>{canManage && <th scope="col">Actions</th>}</tr></thead><tbody>
          {rows.map(record => <tr key={record.id}><td>{record.user?.name || record.userId}</td><td>{roster ? dateLabel(record.date.slice(0,10)) : `${dateLabel(dateKey(record.startAt))} ${timeLabel(record.startAt)}`}</td><td>{roster ? `${record.shiftStartTime}–${record.shiftEndTime}` : `${dateLabel(dateKey(record.endAt))} ${timeLabel(record.endAt)}`}</td><td>{roster ? record.notes || "—" : `${record.reason || "No reason recorded"} · ${record.status.toLowerCase()}`}</td>
            {canManage && <td><div className="scheduling-buttons">{(roster || record.status==="ACTIVE") && <><button className="secondary-action" disabled={roster && (!context || lookupLoading)} aria-label={`Edit ${roster ? "shift" : "leave"} for ${record.user?.name || record.userId}`} onClick={() => setEditor({record})}>Edit</button><button className="secondary-action" onClick={() => {setRemoval(record);setActionError("");}}>{roster ? "Remove shift" : "Cancel leave"}</button></>}</div></td>}
          </tr>)}
        </tbody></table></div>}
      </>}
    </section>
    {editor && <WorkforceEditor kind={kind} {...editor} branchId={branchId} context={context} from={query.from} onClose={() => setEditor(null)} onSaved={saved} />}
    {removal && <SchedulingDialog title={roster ? "Remove roster shift" : "Cancel staff leave"} busy={busy} onClose={() => setRemoval(null)}>
      <p>{roster ? "Remove this shift permanently? Future booking checks will fall back to the applicable work schedule. Existing appointments remain unchanged." : "Cancel this active leave? It will remain in history and stop blocking future bookings."}</p>
      {actionError && <p className="scheduling-error" role="alert">{actionError}</p>}
      <div className="scheduling-dialog-actions"><button className="secondary-action" disabled={busy} onClick={() => setRemoval(null)}>Keep record</button><button className="primary-action" disabled={busy} onClick={async () => {
        setBusy(true);setActionError("");try {if(roster)await workforceService.removeRoster(removal.id);else await workforceService.cancelLeave(removal.id);setRemoval(null);setNotice(roster ? "Roster shift removed." : "Staff leave cancelled.");setQuery(previous => ({...previous,status:""}));setRange(previous => ({...previous,status:""}));setRevision(value => value+1);} catch(error){setActionError(error.message);}finally{setBusy(false);}
      }}>{busy ? "Saving..." : roster ? "Confirm shift removal" : "Confirm leave cancellation"}</button></div>
    </SchedulingDialog>}
  </section>;
}
