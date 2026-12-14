import { useEffect, useState } from "react";
import { patientCrmService } from "../../../services/patientCrmService.js";
import { dateTimeLabel } from "../patientData.js";
const fieldNames = { allergies: 'Allergies', chronicConditions: 'Chronic conditions', emergencyContacts: 'Emergency contacts' };
const display = value => value == null ? 'Not recorded' : JSON.stringify(value, null, 2);
export default function EditHistoryLog({ patientId }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    patientCrmService.history(patientId).then(data => {
      if (!active) return;
      if (!Array.isArray(data)) throw new Error("Invalid medical history response.");
      setHistory(data);
    }).catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [patientId, revision]);
  return <section className="patient-profile-card" aria-busy={loading}>
    <div className="profile-section-header"><div><h2>Medical Field History</h2><p>Recorded changes to allergies, chronic conditions and emergency contacts.</p></div></div>
    {loading ? <p role="status">Loading medical field history...</p> : error ? <div role="alert"><p>{error}</p><button className="secondary-action" onClick={() => setRevision(value => value + 1)}>Retry medical history</button></div> : <>
      {!history.length && <p>No medical field changes recorded.</p>}
      {history.map(item => <details className="patient-api-history" key={item.id}><summary>{fieldNames[item.fieldName] || item.fieldName} — {dateTimeLabel(item.changedAt)}</summary>
        <p className="patient-api-note">Changed by staff ID: {item.changedByUserId}</p>
        <p>Previous value</p><pre className="patient-api-history-value">{display(item.oldValue)}</pre>
        <p>Saved value</p><pre className="patient-api-history-value">{display(item.newValue)}</pre>
      </details>)}
    </>}
  </section>;
}
