import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext.jsx";
import PatientForm from "../components/PatientForm.jsx";

export default function NewPatientPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [created, setCreated] = useState(null);
  const canRead = user.permissions.includes("patients:read");
  return <div className="patient-page">
    <div className="patient-page-header"><div><h1>Add Patient</h1><p>Register a patient in your hospital database.</p></div>
      {canRead && <button className="secondary-action" onClick={() => navigate("/staff/patients")}>Back to Patients</button>}
    </div>
    {created && <p className="patient-api-notice" role="status">Patient registered. Record ID: {created.id}</p>}
    <PatientForm onSaved={patient => { if (canRead) navigate(`/staff/patients/${patient.id}`, { state: { notice: "Patient registered successfully." } }); else setCreated(patient); }}
      onCancel={() => navigate(canRead ? "/staff/patients" : "/staff")} />
  </div>;
}
