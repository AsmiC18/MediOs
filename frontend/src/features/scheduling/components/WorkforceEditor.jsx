import { useState } from "react";
import { workforceService } from "../../../services/workforceService.js";
import { workforceForm, workforcePayload } from "../workforceData.js";
import StaffPicker from "./StaffPicker.jsx";
import SchedulingDialog from "./SchedulingDialog.jsx";

export default function WorkforceEditor({ kind, record, branchId, from, context, onSaved, onClose }) {
  const roster = kind === "roster";
  const [form,setForm] = useState(() => workforceForm(kind,record,from,context));
  const [staff,setStaff] = useState(record ? {id:record.userId,name:record.user?.name || record.userId} : null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const change = event => setForm(previous => ({...previous,[event.target.name]:event.target.value}));
  return <SchedulingDialog title={`${record ? "Edit" : "Add"} ${roster ? "roster shift" : "staff leave"}`} busy={busy} onClose={onClose}>
    <p className="scheduling-note">{roster ? `Shift dates and wall-clock times use ${context.timezone}. Only one shift per staff member per date is supported.` : "Leave dates and times use IST (UTC+05:30). Saved leave is active immediately; there is no approval stage. Existing appointments are not moved automatically."}</p>
    {record ? <p className="scheduling-selected-patient">Staff: {staff.name}</p> : <StaffPicker branchId={branchId} selected={staff} onSelect={setStaff} busy={busy} />}
    {error && <p className="scheduling-error" role="alert">{error}</p>}
    <form onSubmit={async event => {
      event.preventDefault();setBusy(true);setError("");
      try {
        const body=workforcePayload(kind,form,{userId:staff?.id,branchId,record});
        const result=record ? await workforceService.update(kind,record.id,body) : await workforceService.create(kind,body);
        onSaved(result);onClose();
      } catch(error) {setError(error.message);} finally {setBusy(false);}
    }}><fieldset disabled={busy} className="scheduling-fieldset"><div className="scheduling-form-grid">
      {roster ? <>
        <label className="scheduling-field">Shift date<input name="date" type="date" value={form.date} onChange={change} required /></label>
        <label className="scheduling-field">Shift start<input name="shiftStartTime" type="time" value={form.shiftStartTime} onChange={change} required /></label>
        <label className="scheduling-field">Shift end<input name="shiftEndTime" type="time" value={form.shiftEndTime} onChange={change} required /></label>
        <label className="scheduling-field">Shift notes<textarea aria-label="Shift notes" name="notes" value={form.notes} onChange={change} rows={3} /></label>
      </> : <>
        <label className="scheduling-field">Leave start (IST)<input name="startAt" type="datetime-local" value={form.startAt} onChange={change} required /></label>
        <label className="scheduling-field">Leave end (IST)<input name="endAt" type="datetime-local" value={form.endAt} onChange={change} required /></label>
        <label className="scheduling-field">Leave reason<textarea aria-label="Leave reason" name="reason" value={form.reason} onChange={change} rows={3} /></label>
      </>}
    </div><div className="scheduling-dialog-actions"><button type="button" className="secondary-action" onClick={onClose}>Cancel</button><button className="primary-action" disabled={!staff}>{busy ? "Saving..." : roster ? "Save roster shift" : "Save active leave"}</button></div></fieldset></form>
  </SchedulingDialog>;
}
