import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext.jsx";
import { patientCrmService } from "../../../services/patientCrmService.js";
import { ageLabel, dateLabel, displayGender, patientName } from "../patientData.js";
import "../patientCrm.css";

export default function PatientSearchPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ search: "", isAtRisk: "" });
  const [query, setQuery] = useState(filters);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    patientCrmService.list({ ...query, page }).then(data => {
      if (!active) return;
      if (!Array.isArray(data?.data) || !data.meta) throw new Error("Invalid patient list response.");
      if (page > Math.max(1, data.meta.totalPages)) { setPage(Math.max(1, data.meta.totalPages)); return; }
      setResult(data);
    }).catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, page, revision]);
  return <div className="patient-page">
    <header className="patient-page-header"><div><h1>Patients</h1><p>Search and manage hospital patient records.</p></div>
      {user.permissions.includes("patients:create") && <Link className="primary-action" to="/staff/patients/new">Add Patient</Link>}
    </header>
    <form className="patient-search-card patient-api-search" onSubmit={event => { event.preventDefault(); setPage(1); setQuery({ ...filters }); }}>
      <label className="form-field">Patient search<input type="search" value={filters.search} onChange={event => setFilters(previous => ({ ...previous, search: event.target.value }))} placeholder="Name, phone, email or patient ID" /></label>
      <label className="form-field">Follow-up risk<select value={filters.isAtRisk} onChange={event => setFilters(previous => ({ ...previous, isAtRisk: event.target.value }))}>
        <option value="">All patients</option><option value="true">Flagged at risk</option>
      </select></label>
      <button className="secondary-action">Search patients</button>
      <button type="button" className="secondary-action" disabled={loading} onClick={() => setRevision(value => value + 1)}>Refresh patients</button>
    </form>
    <section className="patient-table-card" aria-busy={loading}>
      {loading ? <p className="patient-api-state" role="status">Loading patient records...</p> : error ? <div className="patient-api-state" role="alert"><p>{error}</p><button className="secondary-action" onClick={() => setRevision(value => value + 1)}>Retry patients</button></div> : <>
        <div className="patient-table-header"><div><h2>Patient Records</h2><span>{result?.meta.total || 0} matching patients</span></div></div>
        <div className="patient-table-wrapper"><table className="patient-table">
          <thead><tr><th scope="col">Patient ID</th><th scope="col">Patient</th><th scope="col">Age / Gender</th><th scope="col">Phone</th><th scope="col">Registered</th><th scope="col">Follow-up risk</th><th scope="col">Action</th></tr></thead>
          <tbody>{result?.data.map(patient => <tr key={patient.id}>
            <td className="patient-api-id">{patient.id}</td><td><strong>{patientName(patient)}</strong></td>
            <td>{ageLabel(patient.dateOfBirth)} / {displayGender(patient.gender)}</td><td>{patient.phone}</td><td>{dateLabel(patient.createdAt)}</td>
            <td>{patient.isAtRisk ? <span className="risk-badge">At risk</span> : patient.atRiskEvaluatedAt ? "Not flagged" : "Not evaluated"}</td>
            <td><Link className="view-button" to={`/staff/patients/${patient.id}`} aria-label={`View ${patientName(patient)}`}>View</Link></td>
          </tr>)}
          {!result?.data.length && <tr><td colSpan={7} className="empty-patients">No patient records found. Try another search or register a patient.</td></tr>}
          </tbody>
        </table></div>
        <nav className="patient-api-pagination" aria-label="Patient list pagination"><span>Page {page} of {Math.max(1, result?.meta.totalPages || 0)}</span>
          <button className="secondary-action" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous patients</button>
          <button className="secondary-action" disabled={page >= (result?.meta.totalPages || 0)} onClick={() => setPage(value => value + 1)}>Next patients</button>
        </nav>
      </>}
    </section>
  </div>;
}
