import { useEffect, useState } from "react";
import { patientCrmService } from "../../../services/patientCrmService.js";
import { dateTimeLabel } from "../patientData.js";

const titles = {
  'patient.appointment.scheduled': 'Appointment scheduled',
  'patient.prescription.created': 'Prescription created',
  'patient.invoice.issued': 'Invoice issued',
  'patient.diagnostic.ordered': 'Diagnostic order',
  'patient.insurance_claim.submitted': 'Insurance claim submitted',
};
export default function PatientTimeline({ patientId }) {
  const [result, setResult] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    patientCrmService.timeline(patientId, page).then(data => {
      if (!active) return;
      if (!Array.isArray(data?.data) || !data.meta) throw new Error("Invalid timeline response.");
      setResult(data);
    }).catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [patientId, page, revision]);
  return <section className="patient-profile-card" aria-busy={loading}>
    <div className="profile-section-header"><div><h2>Patient Timeline</h2><p>Appointments, prescriptions, issued invoices, diagnostic orders and submitted claims.</p></div></div>
    {loading ? <p role="status">Loading patient timeline...</p> : error ? <div role="alert"><p>{error}</p><button className="secondary-action" onClick={() => setRevision(value => value + 1)}>Retry timeline</button></div> : <>
      {!result?.data.length && <p>No timeline events recorded.</p>}
      <div className="patient-timeline">{result?.data.map(item => <div className="timeline-item" key={`${item.eventType}-${item.entityId}`}>
        <div className="timeline-marker" /><div className="timeline-content"><div className="timeline-top"><strong>{titles[item.eventType] || item.eventType}</strong><span>{dateTimeLabel(item.occurredAt)}</span></div>
          {item.summary?.status && <p>Status: {item.summary.status.replaceAll("_", " ")}</p>}
          {item.summary?.startAt && <p>Appointment time: {dateTimeLabel(item.summary.startAt)}</p>}
          <small>Record: {item.entityId}</small>
        </div>
      </div>)}</div>
      <nav className="patient-api-pagination" aria-label="Patient timeline pagination"><span>Page {page} of {Math.max(1, result?.meta.totalPages || 0)}</span>
        <button className="secondary-action" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous events</button>
        <button className="secondary-action" disabled={page >= (result?.meta.totalPages || 0)} onClick={() => setPage(value => value + 1)}>Next events</button>
      </nav>
    </>}
  </section>;
}
