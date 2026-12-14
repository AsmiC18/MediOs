import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext.jsx";
import { patientCrmService } from "../../../services/patientCrmService.js";
import { ageLabel, dateLabel, displayGender, patientName } from "../patientData.js";
import PatientForm from "../components/PatientForm.jsx";
import AllergyWarningStrip from "../components/AllergyWarningStrip.jsx";
import PatientTimeline from "../components/PatientTimeline.jsx";
import EditHistoryLog from "../components/EditHistoryLog.jsx";
import "../patientCrm.css";

export default function PatientProfilePage() {
  const { patientId } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const [patient, setPatient] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [activityRevision, setActivityRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState(location.state?.notice || "");
  useEffect(() => {
    let active = true;
    setLoading(true); setPatient(null); setError(""); setEditing(false);
    setNotice(location.state?.notice || "");
    patientCrmService.get(patientId).then(data => { if (active) setPatient(data); })
      .catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [patientId, revision]);
  if (loading) return <p role="status">Loading patient profile...</p>;
  if (error || !patient) return <section className="patient-profile-card" role="alert"><h1>Unable to load patient</h1><p>{error || "Patient not found."}</p><button className="secondary-action" onClick={() => setRevision(value => value + 1)}>Retry profile</button> <Link to="/staff/patients">Back to Patients</Link></section>;
  const editable = user.permissions.includes("patients:update") && !patient.mergedIntoPatientId && !patient.anonymizedAt;
  const contacts = Array.isArray(patient.emergencyContacts) ? patient.emergencyContacts : [];
  return <div className="patient-page patient-api-profile">
    <header className="patient-profile-header"><div><Link className="back-button" to="/staff/patients">Back to Patients</Link><h1>{patientName(patient)}</h1><p>Patient ID: {patient.id}</p></div>
      {editable && !editing && <button className="secondary-action" onClick={() => setEditing(true)}>Edit Patient</button>}
    </header>
    {notice && <p className="patient-api-notice" role="status">{notice}</p>}
    {patient.mergedIntoPatientId && <p className="patient-api-notice">This record has been merged. <Link to={`/staff/patients/${patient.mergedIntoPatientId}`}>Open the retained patient record</Link>.</p>}
    {patient.anonymizedAt && <p className="patient-api-note">This patient record has been anonymized.</p>}
    {editing ? <PatientForm patient={patient} onCancel={() => setEditing(false)} onSaved={saved => { setPatient(saved); setEditing(false); setNotice("Patient changes saved."); setActivityRevision(value => value + 1); }} /> : <>
      {!!patient.allergies?.length && <AllergyWarningStrip allergies={patient.allergies.join(", ")} />}
      <section className="patient-profile-card"><div className="profile-section-header"><div><h2>Patient Information</h2><p>Demographic and contact information saved in the hospital record.</p></div></div>
        <div className="patient-details-grid">
          {[['Full name', patientName(patient)], ['Phone', patient.phone], ['Email', patient.email || 'Not recorded'], ['Date of birth', dateLabel(patient.dateOfBirth)], ['Age', ageLabel(patient.dateOfBirth)], ['Gender', displayGender(patient.gender)], ['Registered', dateLabel(patient.createdAt)], ['Last updated', dateLabel(patient.updatedAt)], ['Branch scope', patient.branchId || 'Hospital-wide']].map(([label,value]) => <div className="patient-detail" key={label}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
      </section>
      <section className="patient-profile-card"><h2>Medical information</h2><div className="medical-information"><div><span>Allergies</span><strong>{patient.allergies?.join(", ") || "None recorded"}</strong></div><div><span>Chronic conditions</span><strong>{patient.chronicConditions?.join(", ") || "None recorded"}</strong></div></div></section>
      <section className="patient-profile-card"><h2>Emergency contacts</h2>{contacts.length ? contacts.map((contact,index) => <p key={index}><strong>{contact.name}</strong> — {contact.phone}{contact.relationship ? ` (${contact.relationship})` : ""}</p>) : <p>No emergency contacts recorded.</p>}</section>
      <section className="patient-profile-card"><h2>ABHA / Digital Health ID</h2><p>{patient.abhaId || "No ABHA number recorded."}</p>{patient.abhaId && <p className="patient-api-note">Recorded number only. ABDM verification and account linking are not confirmed by this screen.</p>}</section>
      <section className="patient-profile-card"><h2>Follow-up risk</h2><p>{patient.isAtRisk ? "Flagged for follow-up" : patient.atRiskEvaluatedAt ? "Not currently flagged" : "Not evaluated"}</p>{patient.suggestedAction && <p>{patient.suggestedAction}</p>}{patient.atRiskEvaluatedAt && <p className="patient-api-note">Last evaluated: {dateLabel(patient.atRiskEvaluatedAt)}</p>}</section>
      <PatientTimeline key={`timeline-${patient.id}-${activityRevision}`} patientId={patient.id} />
      <EditHistoryLog key={`history-${patient.id}-${activityRevision}`} patientId={patient.id} />
    </>}
  </div>;
}
