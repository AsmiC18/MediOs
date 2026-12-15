import { useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext.jsx";
import { patientCrmService } from "../../../services/patientCrmService.js";
import { schedulingService } from "../../../services/schedulingService.js";
import { patientName } from "../../patientCrm/patientData.js";
import { appointmentFields, appointmentPayload, resourcesForBranch } from "../schedulingData.js";
import SchedulingDialog from "./SchedulingDialog.jsx";

export default function AppointmentEditor({ appointment, resources, branches, date, defaultBranchId = "", onSaved, onClose }) {
  const { user } = useAuth();
  const [form, setForm] = useState(() => appointment ? appointmentFields(appointment) : { date, endDate: date, startTime: "09:00", endTime: "09:30", resourceIds: [], reason: "", notes: "" });
  const [branchId, setBranchId] = useState(appointment?.branchId || user.branchId || defaultBranchId);
  const [patient, setPatient] = useState(appointment?.patient || null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState(null);
  const [patients, setPatients] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const options = resourcesForBranch(resources, branchId);
  useEffect(() => {
    if (query === null) return;
    let active = true;
    setSearching(true); setSearchError(""); setPatients(null);
    patientCrmService.list({ search: query.search, limit: 20 }).then(data => { if (active) setPatients(data); })
      .catch(error => { if (active) setSearchError(error.message); })
      .finally(() => { if (active) setSearching(false); });
    return () => { active = false; };
  }, [query]);
  const change = event => {
    const { name, value } = event.target;
    setForm(previous => ({ ...previous, [name]: value, ...(name === "date" && previous.endDate === previous.date ? { endDate: value } : {}) }));
  };
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      if (form.resourceIds.some(id => !options.some(resource => resource.id === id))) throw new Error("One or more selected resources are inactive or outside this branch. Choose active resources before saving.");
      const body = appointmentPayload(form, { patientId: patient?.id, branchId, original: appointment });
      const result = appointment ? await schedulingService.update(appointment.id, body) : await schedulingService.create(body);
      onSaved(result); onClose();
    } catch (error) { setError(error.message || "Unable to save appointment."); }
    finally { setBusy(false); }
  };
  return <SchedulingDialog title={appointment ? "Edit appointment" : "New appointment"} busy={busy} onClose={onClose}>
    <p className="scheduling-note">All dates and times below use India Standard Time (UTC+05:30). The server checks conflicts and configured booking rules when you save.</p>
    {!appointment && <section className="scheduling-patient-picker">
      <form className="scheduling-patient-search" onSubmit={event => { event.preventDefault(); setQuery({ search: search.trim() }); }}>
        <label className="scheduling-field">Find patient<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, phone, email or patient ID" disabled={busy} /></label>
        <button className="secondary-action" disabled={busy || searching}>Search patients</button>
      </form>
      {searching && <p role="status">Searching patients...</p>}
      {searchError && <p className="scheduling-error" role="alert">{searchError}</p>}
      {patients && <div className="scheduling-patient-results">{patients.data.map(result => <button type="button" className="secondary-action" key={result.id} disabled={busy} aria-pressed={patient?.id === result.id} onClick={() => {
        setPatient(result); if (!user.branchId && result.branchId) { setBranchId(result.branchId); setForm(previous => ({ ...previous, resourceIds: [] })); }
      }}>{patientName(result)} · {result.phone}</button>)}
        {!patients.data.length && <p>No patients found. Register the patient from the Patients page first.</p>}
        {patients.meta.total > patients.data.length && <p>Showing the first 20 matches. Refine the search to find the patient.</p>}
      </div>}
    </section>}
    <p className="scheduling-selected-patient">{patient ? `Patient: ${patientName(patient)} (${patient.phone})` : "No patient selected."}</p>
    {error && <p className="scheduling-error" role="alert">{error}</p>}
    <form onSubmit={submit}><fieldset className="scheduling-fieldset" disabled={busy}>
      <div className="scheduling-form-grid">
        <label className="scheduling-field">Start date<input type="date" name="date" value={form.date} onChange={change} required /></label>
        <label className="scheduling-field">Start time<input type="time" name="startTime" value={form.startTime} onChange={change} required /></label>
        <label className="scheduling-field">End date<input type="date" name="endDate" value={form.endDate} onChange={change} required /></label>
        <label className="scheduling-field">End time<input type="time" name="endTime" value={form.endTime} onChange={change} required /></label>
        {!appointment && !user.branchId && <label className="scheduling-field">Appointment branch<select aria-label="Appointment branch" value={branchId} onChange={event => { setBranchId(event.target.value); setForm(previous => ({ ...previous, resourceIds: [] })); }}>
          <option value="">Hospital-wide resources</option>{branchId && !branches.some(branch => branch.id === branchId) && <option value={branchId}>Patient's assigned branch</option>}
          {branches.filter(branch => branch.isActive).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select></label>}
      </div>
      <h3>Doctor, room and other resources</h3><p className="scheduling-note">Select at least one. All selected resources are reserved for the full appointment.</p>
      <div className="scheduling-resource-options">{options.map(resource => <label key={resource.id}><input type="checkbox" checked={form.resourceIds.includes(resource.id)} onChange={event => setForm(previous => ({ ...previous, resourceIds: event.target.checked ? [...previous.resourceIds, resource.id] : previous.resourceIds.filter(id => id !== resource.id) }))} />{resource.name} <small>{resource.type.replaceAll("_", " ")}</small></label>)}</div>
      {!options.length && <p>No active resources in this branch. Close this form and add a scheduling resource first.</p>}
      {form.resourceIds.some(id => !options.some(resource => resource.id === id)) && <p className="scheduling-error">An existing resource is no longer available. <button type="button" className="secondary-action" onClick={() => setForm(previous => ({ ...previous, resourceIds: previous.resourceIds.filter(id => options.some(resource => resource.id === id)) }))}>Remove unavailable resources</button></p>}
      <div className="scheduling-form-grid">
        <label className="scheduling-field">Reason<input name="reason" value={form.reason} onChange={change} /></label>
        <label className="scheduling-field">Notes<textarea name="notes" aria-label="Appointment notes" value={form.notes} onChange={change} rows={3} /></label>
      </div>
      <div className="scheduling-dialog-actions"><button type="button" className="secondary-action" onClick={onClose}>Cancel</button><button className="primary-action" disabled={!patient || !form.resourceIds.length}>{busy ? "Saving..." : appointment ? "Save appointment changes" : "Book appointment"}</button></div>
    </fieldset></form>
  </SchedulingDialog>;
}
