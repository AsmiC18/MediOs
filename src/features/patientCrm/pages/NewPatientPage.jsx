
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

const STORAGE_KEY = "medios_patients";

export default function NewPatientPage() {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    age: "",
    gender: "",
    address: "",
    emergencyContact: "",
    allergies: "",
    medicalFlags: "",
    abha: "",
  });

  const [linkAbha, setLinkAbha] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));

    setError("");
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setError("");

    if (!formData.name.trim()) {
      setError("Patient name is required.");
      return;
    }

    if (!formData.phone.trim()) {
      setError("Phone number is required.");
      return;
    }

    if (!/^\d{10}$/.test(formData.phone.trim())) {
      setError("Enter a valid 10-digit phone number.");
      return;
    }

    if (!formData.age || Number(formData.age) < 0 || Number(formData.age) > 120) {
      setError("Enter a valid patient age.");
      return;
    }

    if (!formData.gender) {
      setError("Please select gender.");
      return;
    }

    if (linkAbha && !formData.abha.trim()) {
      setError("Enter the patient's ABHA number or choose Skip for now.");
      return;
    }

    const storedPatients = localStorage.getItem(STORAGE_KEY);
    const patients = storedPatients ? JSON.parse(storedPatients) : [];

    const duplicatePhone = patients.some(
      (patient) => patient.phone === formData.phone.trim()
    );

    if (duplicatePhone) {
      setError("A patient with this phone number already exists.");
      return;
    }

    const nextNumber = patients.length + 1;
    const patientId = `P${String(nextNumber).padStart(3, "0")}`;

    const newPatient = {
      id: patientId,
      name: formData.name.trim(),
      phone: formData.phone.trim(),
      age: Number(formData.age),
      gender: formData.gender,
      address: formData.address.trim(),
      emergencyContact: formData.emergencyContact.trim(),
      allergies: formData.allergies.trim() || "None",
      medicalFlags: formData.medicalFlags.trim() || "None",
      abha: linkAbha ? formData.abha.trim() : "",
      abhaStatus: linkAbha ? "Pending verification" : "Not linked",
      lastVisit: "New Patient",
      status: "Active",
      atRisk: false,
    };

    const updatedPatients = [...patients, newPatient];

    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedPatients));

    navigate(`/staff/patients/${patientId}`);
  };

  return (
    <div className="patient-page">
      <div className="patient-page-header">
        <div>
          <h1>Add Patient</h1>
          <p>Create a new patient record.</p>
        </div>

        <button
          type="button"
          className="secondary-action"
          onClick={() => navigate("/staff/patients")}
        >
          ← Back to Patients
        </button>
      </div>

      <section className="patient-form-card">
        <form onSubmit={handleSubmit}>
          <div className="form-section">
            <h2>Patient Information</h2>
            <p className="form-section-description">
              Enter the patient's basic identification and contact details.
            </p>

            <div className="form-grid">
              <div className="form-field">
                <label htmlFor="patient-name">Full Name *</label>
                <input
                  id="patient-name"
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Enter patient name"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="patient-phone">Phone Number *</label>
                <input
                  id="patient-phone"
                  type="tel"
                  name="phone"
                  value={formData.phone}
                  onChange={handleChange}
                  placeholder="10-digit phone number"
                  maxLength={10}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="patient-age">Age *</label>
                <input
                  id="patient-age"
                  type="number"
                  name="age"
                  value={formData.age}
                  onChange={handleChange}
                  placeholder="Age"
                  min="0"
                  max="120"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="patient-gender">Gender *</label>
                <select
                  id="patient-gender"
                  name="gender"
                  value={formData.gender}
                  onChange={handleChange}
                  required
                >
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="form-field full-width">
                <label htmlFor="patient-address">Address</label>
                <textarea
                  id="patient-address"
                  name="address"
                  value={formData.address}
                  onChange={handleChange}
                  placeholder="Enter patient address"
                  rows="3"
                />
              </div>

              <div className="form-field">
                <label htmlFor="patient-emergency">Emergency Contact</label>
                <input
                  id="patient-emergency"
                  type="tel"
                  name="emergencyContact"
                  value={formData.emergencyContact}
                  onChange={handleChange}
                  placeholder="Emergency contact number"
                />
              </div>
            </div>
          </div>

          <div className="form-section">
            <h2>Medical Information</h2>
            <p className="form-section-description">
              Medical flags should be clearly available to staff.
            </p>

            <div className="form-grid">
              <div className="form-field full-width">
                <label htmlFor="patient-allergies">Allergies</label>
                <textarea
                  id="patient-allergies"
                  name="allergies"
                  value={formData.allergies}
                  onChange={handleChange}
                  placeholder="Example: Penicillin, peanuts, latex"
                  rows="3"
                />
              </div>

              <div className="form-field full-width">
                <label htmlFor="patient-medical-flags">Medical Flags</label>
                <textarea
                  id="patient-medical-flags"
                  name="medicalFlags"
                  value={formData.medicalFlags}
                  onChange={handleChange}
                  placeholder="Important medical information or flags"
                  rows="3"
                />
              </div>
            </div>
          </div>

          {/* ABHA is part of patient registration, not a separate page. */}

          <div className="form-section">
            <h2>ABHA / Digital Health ID</h2>
            <p className="form-section-description">
              Link the patient's ABHA number if they have one. This is optional.
            </p>

            <label className="abha-registration-choice">
              <input
                type="checkbox"
                checked={linkAbha}
                onChange={(event) => {
                  setLinkAbha(event.target.checked);
                  setError("");
                  if (!event.target.checked) {
                    setFormData((previous) => ({
                      ...previous,
                      abha: "",
                    }));
                  }
                }}
              />
              <span>Patient has an ABHA number</span>
            </label>

            {linkAbha && (
              <div className="form-field abha-registration-field">
                <label htmlFor="patient-abha-number">ABHA Number</label>
                <input
                  id="patient-abha-number"
                  type="text"
                  name="abha"
                  value={formData.abha}
                  onChange={handleChange}
                  placeholder="Enter ABHA number"
                />
                <small>
                  The number will be saved as pending verification.
                  Actual verification requires ABDM integration.
                </small>
              </div>
            )}

            {!linkAbha && (
              <p className="abha-registration-skip">
                No ABHA number? Continue with patient registration.
                You can link it later from the patient profile.
              </p>
            )}
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}

          <div className="form-actions">
            <button
              type="button"
              className="secondary-action"
              onClick={() => navigate("/staff/patients")}
            >
              Cancel
            </button>

            <button type="submit" className="primary-action">
              Save Patient
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
