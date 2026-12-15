import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../../context/AuthContext.jsx";
import { schedulingService } from "../../../services/schedulingService.js";
import { staffService } from "../../../services/staffService.js";
import { calendarWindow, dateKey, dateLabel, navigateDate } from "../schedulingData.js";
import CalendarView from "../components/CalendarView.jsx";
import AppointmentEditor from "../components/AppointmentEditor.jsx";
import AppointmentDetails from "../components/AppointmentDetails.jsx";
import ResourceEditor from "../components/ResourceEditor.jsx";
import "../scheduling.css";

export default function CalendarPage() {
  const { user } = useAuth();
  const canManage = user.permissions.includes("scheduling:manage");
  const canReadPatients = user.permissions.includes("patients:read");
  const canReadBranches = user.permissions.includes("branches:read");
  const [date, setDate] = useState(dateKey());
  const [view, setView] = useState("day");
  const [status, setStatus] = useState("");
  const [branchId, setBranchId] = useState(user.branchId || "");
  const [resourceId, setResourceId] = useState("");
  const [appointments, setAppointments] = useState([]);
  const [resources, setResources] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [lookupLoading, setLookupLoading] = useState(true);
  const [error, setError] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [revision, setRevision] = useState(0);
  const [lookupRevision, setLookupRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [resourceEditor, setResourceEditor] = useState(false);
  const window = useMemo(() => calendarWindow(date, view), [date, view]);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    schedulingService.appointments({ startAt: window.startAt, endAt: window.endAt, status, branchId }).then(data => {
      if (!active) return;
      if (!Array.isArray(data)) throw new Error("Invalid appointment list response.");
      setAppointments(data);
    }).catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [window, status, branchId, revision]);
  useEffect(() => {
    let active = true;
    setLookupLoading(true); setLookupError("");
    Promise.allSettled([schedulingService.resources(), canReadBranches ? staffService.branches() : Promise.resolve([])]).then(([resourceResult, branchResult]) => {
      if (!active) return;
      const resourcesOk = resourceResult.status === "fulfilled" && Array.isArray(resourceResult.value);
      const branchesOk = branchResult.status === "fulfilled" && Array.isArray(branchResult.value);
      setResources(resourcesOk ? resourceResult.value : []); setBranches(branchesOk ? branchResult.value : []);
      if (!resourcesOk || !branchesOk) setLookupError("Resource or branch options could not be loaded. Retry options before booking.");
      setLookupLoading(false);
    });
    return () => { active = false; };
  }, [lookupRevision, canReadBranches]);
  const visible = appointments.filter(appointment => !resourceId || appointment.resources.some(link => link.resourceId === resourceId));
  const saved = (appointment, message = "Appointment saved.") => {
    setNotice(message); setDate(dateKey(appointment.startAt)); setStatus(""); setResourceId(""); setBranchId(user.branchId || appointment.branchId || ""); setRevision(value => value + 1);
  };
  return <div className="connected-scheduling">
    <header className="patient-page-header"><div><h1>Scheduling</h1><p>Appointments, doctors, rooms and resource reservations.</p></div>
      {canManage && <div className="scheduling-buttons"><button className="secondary-action" disabled={lookupLoading} onClick={() => setResourceEditor(true)}>Add resource</button><button className="primary-action" disabled={!canReadPatients || lookupLoading || !resources.some(resource => resource.status === "ACTIVE")} onClick={() => setEditor({ appointment: null })}>New appointment</button></div>}
    </header>
    <p className="scheduling-note">All calendar times use India Standard Time (UTC+05:30).</p>
    {notice && <p role="status" className="scheduling-notice">{notice}</p>}
    {canManage && !canReadPatients && <p className="scheduling-note">Booking a new appointment requires permission to search patient records. Existing appointments can still be managed.</p>}
    {lookupError && <p className="scheduling-error" role="alert">{lookupError} <button className="secondary-action" disabled={lookupLoading} onClick={() => setLookupRevision(value => value + 1)}>Retry options</button></p>}
    {!lookupLoading && !lookupError && !resources.length && <p className="scheduling-note">No scheduling resources exist yet.{canManage ? " Add a doctor or room resource to start booking." : " Ask an administrator to configure scheduling resources."}</p>}
    <div className="scheduling-toolbar">
      <label className="scheduling-field">Calendar date<input aria-label="Calendar date" type="date" value={date} onChange={event => { if (event.target.value) setDate(event.target.value); }} /></label>
      <label className="scheduling-field">Calendar view<select aria-label="Calendar view" value={view} onChange={event => setView(event.target.value)}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></select></label>
      <label className="scheduling-field">Appointment status<select aria-label="Appointment status" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option><option value="SCHEDULED">Scheduled</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option><option value="NO_SHOW">No-show</option></select></label>
      <label className="scheduling-field">Resource filter<select aria-label="Resource filter" value={resourceId} onChange={event => setResourceId(event.target.value)}><option value="">All resources</option>{resources.map(resource => <option value={resource.id} key={resource.id}>{resource.name}{resource.status !== "ACTIVE" ? " (inactive)" : ""}</option>)}</select></label>
      {!user.branchId && canReadBranches && <label className="scheduling-field">Branch filter<select aria-label="Branch filter" value={branchId} onChange={event => setBranchId(event.target.value)}><option value="">All permitted branches</option>{branches.map(branch => <option value={branch.id} key={branch.id}>{branch.name}</option>)}</select></label>}
      <button className="secondary-action" disabled={loading} onClick={() => { setRevision(value => value + 1); setLookupRevision(value => value + 1); }}>Refresh calendar</button>
    </div>
    <section className="scheduling-calendar" aria-busy={loading}>
      <header className="scheduling-calendar-heading"><div><h2>{view === "month" ? dateLabel(`${date.slice(0,7)}-01`).replace(/^1 /, "") : view === "week" ? `${dateLabel(window.days[0])} – ${dateLabel(window.days[6])}` : dateLabel(date)}</h2><small>{visible.length} appointments in this view</small></div>
        <div className="scheduling-buttons"><button className="secondary-action" onClick={() => setDate(previous => navigateDate(previous, view, -1))}>Previous period</button><button className="secondary-action" onClick={() => setDate(dateKey())}>Today</button><button className="secondary-action" onClick={() => setDate(previous => navigateDate(previous, view, 1))}>Next period</button></div>
      </header>
      {loading ? <p className="scheduling-state" role="status">Loading appointments...</p> : error ? <div className="scheduling-state" role="alert"><p>{error}</p><button className="secondary-action" onClick={() => setRevision(value => value + 1)}>Retry calendar</button></div> : <CalendarView view={view} date={date} days={window.days} appointments={visible} onSelect={setSelectedId} />}
    </section>
    {editor && <AppointmentEditor {...editor} date={date} defaultBranchId={branchId} resources={resources} branches={branches} onSaved={saved} onClose={() => setEditor(null)} />}
    {selectedId && <AppointmentDetails id={selectedId} onClose={() => setSelectedId(null)} onSaved={saved} onEdit={appointment => { setSelectedId(null); setEditor({ appointment }); }} />}
    {resourceEditor && <ResourceEditor branches={branches} onClose={() => setResourceEditor(false)} onSaved={() => { setLookupRevision(value => value + 1); setNotice("Scheduling resource created."); }} />}
  </div>;
}
