import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext.jsx";
import { schedulingService } from "../../../services/schedulingService.js";
import { patientName } from "../../patientCrm/patientData.js";
import { dateKey, dateLabel, statusLabel, timeLabel } from "../schedulingData.js";
import SchedulingDialog from "./SchedulingDialog.jsx";

export default function AppointmentDetails({ id, onEdit, onSaved, onClose }) {
  const { user } = useAuth();
  const [appointment, setAppointment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    schedulingService.get(id).then(result => { if (active) setAppointment(result); })
      .catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, revision]);
  const applyStatus = async () => {
    setBusy(true); setError("");
    try {
      const result = pending === "CANCELLED" ? await schedulingService.cancel(id) : await schedulingService.update(id, { status: pending });
      setAppointment(result); setPending(""); onSaved(result, `Appointment ${statusLabel(result.status).toLowerCase()}.`);
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  };
  const canManage = user.permissions.includes("scheduling:manage");
  return <SchedulingDialog title="Appointment details" busy={busy} onClose={onClose}>
    {loading ? <p role="status">Loading appointment...</p> : !appointment ? <div role="alert"><p>{error}</p><button className="secondary-action" onClick={() => setRevision(value => value + 1)}>Retry appointment</button></div> : <>
      {error && <p className="scheduling-error" role="alert">{error}</p>}
      <dl className="scheduling-details">
        <div><dt>Patient</dt><dd>{user.permissions.includes("patients:read") ? <Link to={`/staff/patients/${appointment.patientId}`} onClick={onClose}>{patientName(appointment.patient)}</Link> : patientName(appointment.patient)}</dd></div>
        <div><dt>Status</dt><dd>{statusLabel(appointment.status)}</dd></div>
        <div><dt>Start (IST)</dt><dd>{dateLabel(dateKey(appointment.startAt))} · {timeLabel(appointment.startAt)}</dd></div>
        <div><dt>End (IST)</dt><dd>{dateLabel(dateKey(appointment.endAt))} · {timeLabel(appointment.endAt)}</dd></div>
        <div><dt>Resources</dt><dd>{appointment.resources.map(link => link.resource.name).join(", ")}</dd></div>
        <div><dt>Reason</dt><dd>{appointment.reason || "Not recorded"}</dd></div>
        <div><dt>Notes</dt><dd>{appointment.notes || "Not recorded"}</dd></div>
        <div><dt>Appointment ID</dt><dd>{appointment.id}</dd></div>
      </dl>
      {appointment.status === 'SCHEDULED' && user.permissions.includes('opd:read') && user.permissions.includes('opd:manage') && <p><Link
        to="/staff/departments/opd"
        state={{ checkInAppointmentId: appointment.id, queueDate: new Date(appointment.startAt).toISOString().slice(0, 10), branchId: appointment.branchId }}
        onClick={onClose}>Check in for OPD</Link></p>}
      {canManage && appointment.status === "SCHEDULED" && <>
        {pending ? <section className="scheduling-confirmation"><p>Change this appointment to <strong>{statusLabel(pending)}</strong>? This status cannot be reversed from this screen.</p>
          <div className="scheduling-buttons"><button className="secondary-action" disabled={busy} onClick={() => setPending("")}>Keep scheduled</button><button className="primary-action" disabled={busy} onClick={applyStatus}>{busy ? "Saving..." : "Confirm appointment status"}</button></div>
        </section> : <div className="scheduling-buttons">
          <button className="primary-action" onClick={() => onEdit(appointment)}>Reschedule / edit</button>
          <button className="secondary-action" onClick={() => setPending("COMPLETED")}>Mark completed</button>
          <button className="secondary-action" onClick={() => setPending("NO_SHOW")}>Mark no-show</button>
          <button className="secondary-action" onClick={() => setPending("CANCELLED")}>Cancel appointment</button>
        </div>}
      </>}
      {appointment.status !== "SCHEDULED" && <p className="scheduling-note">This appointment is {statusLabel(appointment.status).toLowerCase()}. Rescheduling and further status changes are unavailable.</p>}
    </>}
  </SchedulingDialog>;
}
