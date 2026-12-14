import { useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext.jsx";
import { patientCrmService } from "../../../services/patientCrmService.js";
import { staffService } from "../../../services/staffService.js";
import { patientFormValues, patientPayload } from "../patientData.js";
import "../patientCrm.css";

export default function PatientForm({ patient, onSaved, onCancel }) {
  const { user } = useAuth();
  const [form, setForm] = useState(() => patientFormValues(patient));
  const [branchId, setBranchId] = useState("");
  const [branches, setBranches] = useState([]);
  const [branchError, setBranchError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [branchRevision, setBranchRevision] = useState(0);
  const canReadBranches = user.permissions.includes("branches:read");
  useEffect(() => {
    if (patient || user.branchId || !canReadBranches) return;
    let active = true;
    setBranchError("");
    staffService.branches().then(data => { if (active) setBranches(data.filter(branch => branch.isActive)); })
      .catch(() => { if (active) setBranchError("Branch options could not be loaded. Retry to choose a branch, or leave hospital-wide registration selected."); });
    return () => { active = false; };
  }, [patient?.id, user.branchId, canReadBranches, branchRevision]);
  const change = event => setForm(previous => ({ ...previous, [event.target.name]: event.target.value }));
  const contactChange = (index, field, value) => setForm(previous => ({ ...previous,
    emergencyContacts: previous.emergencyContacts.map((contact, current) => current === index ? { ...contact, [field]: value } : contact),
  }));
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const body = patientPayload(form, { creating: !patient, branchId, original: patient });
      const saved = patient ? await patientCrmService.update(patient.id, body) : await patientCrmService.create(body);
      onSaved(saved);
      if (!patient) setForm(patientFormValues());
    } catch (error) { setError(error.message || "Unable to save the patient record."); }
    finally { setBusy(false); }
  };
  return <form className="patient-form-card patient-api-form" onSubmit={submit}>
    {error && <p className="form-error" role="alert">{error}</p>}
    <fieldset disabled={busy} className="patient-api-fieldset">
      <section className="form-section">
        <h2>Patient information</h2><p className="form-section-description">First name and phone are required. Other details can be added when known.</p>
        <div className="form-grid">
          <label className="form-field">First name *<input name="firstName" value={form.firstName} onChange={change} minLength={2} required autoComplete="given-name" /></label>
          <label className="form-field">Last name<input name="lastName" value={form.lastName} onChange={change} autoComplete="family-name" /></label>
          <label className="form-field">Phone number *<input name="phone" type="tel" value={form.phone} onChange={change} required placeholder="10-digit Indian mobile or +91 number" autoComplete="tel" /></label>
          <label className="form-field">Email address<input name="email" type="email" value={form.email} onChange={change} autoComplete="email" /></label>
          <label className="form-field">Date of birth<input name="dateOfBirth" type="date" value={form.dateOfBirth} onChange={change} max={new Date().toLocaleDateString("en-CA")} /></label>
          <label className="form-field" htmlFor="patient-gender">Gender<select id="patient-gender" name="gender" aria-label="Gender" value={form.gender} onChange={change}>
            <option value="">Not recorded</option><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option><option value="PREFER_NOT_TO_SAY">Prefer not to say</option>
          </select></label>
          {!patient && !user.branchId && <label className="form-field" htmlFor="patient-branch">Branch<select id="patient-branch" aria-label="Branch" value={branchId} onChange={event => setBranchId(event.target.value)}>
            <option value="">Hospital-wide registration</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select></label>}
        </div>
        {!patient && user.branchId && <p className="patient-api-note">This record will be registered in your assigned branch.</p>}
        {branchError && <p className="patient-api-note" role="alert">{branchError} <button type="button" className="secondary-action" onClick={() => setBranchRevision(value => value + 1)}>Retry branches</button></p>}
      </section>
      <section className="form-section">
        <h2>Medical information</h2><p className="form-section-description">Separate allergies and chronic conditions with commas.</p>
        <div className="form-grid">
          <label className="form-field" htmlFor="patient-allergies">Allergies<textarea id="patient-allergies" name="allergies" aria-label="Allergies" rows={3} value={form.allergies} onChange={change} placeholder="Penicillin, latex" /></label>
          <label className="form-field" htmlFor="patient-conditions">Chronic conditions<textarea id="patient-conditions" name="chronicConditions" aria-label="Chronic conditions" rows={3} value={form.chronicConditions} onChange={change} placeholder="Diabetes, hypertension" /></label>
        </div>
      </section>
      <section className="form-section">
        <h2>Emergency contacts</h2><p className="form-section-description">Optional. Each added contact needs a name and phone number.</p>
        {form.emergencyContacts.map((contact, index) => <div className="patient-contact-row" key={index}>
          <label className="form-field">Contact {index + 1} name<input value={contact.name} onChange={event => contactChange(index, "name", event.target.value)} required /></label>
          <label className="form-field">Contact {index + 1} phone<input type="tel" value={contact.phone} onChange={event => contactChange(index, "phone", event.target.value)} required /></label>
          <label className="form-field">Contact {index + 1} relationship<input value={contact.relationship || ""} onChange={event => contactChange(index, "relationship", event.target.value)} /></label>
          <button type="button" className="secondary-action" aria-label={`Remove emergency contact ${index + 1}`} onClick={() => setForm(previous => ({ ...previous, emergencyContacts: previous.emergencyContacts.filter((_, current) => current !== index) }))}>Remove</button>
        </div>)}
        <button type="button" className="secondary-action" onClick={() => setForm(previous => ({ ...previous, emergencyContacts: [...previous.emergencyContacts, { name: "", phone: "", relationship: "" }] }))}>Add emergency contact</button>
      </section>
      <section className="form-section">
        <h2>ABHA number (optional)</h2><p className="form-section-description">This saves the number in the record. It does not verify it or link the account with ABDM.</p>
        <label className="form-field">ABHA number<input name="abhaId" value={form.abhaId} onChange={change} /></label>
      </section>
      <div className="form-actions">
        <button type="button" className="secondary-action" onClick={onCancel}>Cancel</button>
        <button type="submit" className="primary-action">{busy ? "Saving..." : patient ? "Save patient changes" : "Register patient"}</button>
      </div>
    </fieldset>
    {busy && <p role="status">Saving patient record...</p>}
  </form>;
}
