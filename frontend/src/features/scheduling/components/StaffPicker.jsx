import { useEffect, useState } from "react";
import { staffService } from "../../../services/staffService.js";
import { compatibleStaff } from "../workforceData.js";

export default function StaffPicker({ branchId, selected, onSelect, busy }) {
  const [search,setSearch] = useState("");
  const [query,setQuery] = useState(null);
  const [results,setResults] = useState(null);
  const [loading,setLoading] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => {
    if (!query) return;
    let active = true; setLoading(true); setError(""); setResults(null);
    staffService.list({search:query.search,status:"ACTIVE",limit:20}).then(data => { if (active) setResults(data); })
      .catch(error => { if (active) setError(error.message); }).finally(() => { if (active) setLoading(false); });
    return () => {active=false;};
  },[query,branchId]);
  return <section><form className="scheduling-patient-search" onSubmit={event => {event.preventDefault();setQuery({search:search.trim()});}}>
    <label className="scheduling-field">Find staff<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Name, email or phone" disabled={busy} /></label>
    <button className="secondary-action" disabled={busy || loading}>Search staff</button>
  </form>
    {loading && <p role="status">Searching staff...</p>}{error && <p className="scheduling-error" role="alert">{error}</p>}
    {results && <div className="scheduling-patient-results">{compatibleStaff(results.data,branchId).map(person => <button key={person.id} type="button" className="secondary-action" aria-pressed={selected?.id===person.id} disabled={busy} onClick={() => onSelect(person)}>{person.name} · {person.role?.name?.replaceAll("_"," ")}</button>)}
      {!compatibleStaff(results.data,branchId).length && <p>No active staff in these results can be assigned to this branch. Refine the search or choose another branch.</p>}
      {results.meta.total > results.data.length && <p>Showing the first 20 results. Refine the search to find the staff member.</p>}
    </div>}
    <p className="scheduling-selected-patient">{selected ? `Staff: ${selected.name}` : "No staff member selected."}</p>
  </section>;
}
