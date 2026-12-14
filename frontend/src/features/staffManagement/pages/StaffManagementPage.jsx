import { useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext.jsx";
import { staffService } from "../../../services/staffService.js";
import StaffDialog from "../components/StaffDialog.jsx";
import StaffEditor from "../components/StaffEditor.jsx";
import "../staffManagement.css";

export default function StaffManagementPage() {
  const { user } = useAuth();
  const canManage = user.permissions.includes("users:manage");
  const canReadRoles = user.permissions.includes("roles:read");
  const canReadBranches = user.permissions.includes("branches:read");
  const [filters, setFilters] = useState({ search: "", status: "" });
  const [query, setQuery] = useState(filters);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lookups, setLookups] = useState({ roles: [], branches: [], branchesReady: false });
  const [lookupError, setLookupError] = useState("");
  const [lookupLoading, setLookupLoading] = useState(true);
  const [lookupRevision, setLookupRevision] = useState(0);
  const [editor, setEditor] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusError, setStatusError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    staffService.list({ ...query, page }).then(data => {
      if (!active) return;
      if (!Array.isArray(data?.data) || !data.meta) throw new Error("Invalid staff list response.");
      if (page > Math.max(1, data.meta.totalPages)) { setPage(Math.max(1, data.meta.totalPages)); return; }
      setResult(data);
    }).catch(error => { if (active) setError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, page, revision]);

  useEffect(() => {
    let active = true;
    setLookupLoading(true); setLookupError("");
    Promise.allSettled([
      canReadRoles ? staffService.roles() : Promise.resolve([]),
      canReadBranches ? staffService.branches() : Promise.resolve([]),
    ]).then(([roles, branches]) => {
      if (!active) return;
      const rolesOk = roles.status === "fulfilled" && Array.isArray(roles.value);
      const branchesOk = branches.status === "fulfilled" && Array.isArray(branches.value);
      setLookups({ roles: rolesOk ? roles.value : [], branches: branchesOk ? branches.value : [], branchesReady: canReadBranches && branchesOk });
      if (!rolesOk || !branchesOk) setLookupError("Some role or branch options could not be loaded. Staff records are still available.");
      setLookupLoading(false);
    });
    return () => { active = false; };
  }, [canReadRoles, canReadBranches, lookupRevision]);

  const saved = message => { setNotice(message); setRevision(value => value + 1); };
  const branchName = staff => !staff.branchId ? "Hospital-wide" : lookups.branches.find(branch => branch.id === staff.branchId)?.name || "Assigned branch";
  const changeStatus = async () => {
    setStatusBusy(true); setStatusError("");
    try {
      const next = statusTarget.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
      await staffService.setStatus(statusTarget.id, next);
      saved(next === "ACTIVE" ? "Staff account activated." : "Staff account deactivated and sessions revoked.");
      setStatusTarget(null);
    } catch (error) { setStatusError(error.message); }
    finally { setStatusBusy(false); }
  };

  return <section className="staff-management">
    <header className="patient-page-header">
      <div><h1>Staff management</h1><p>Manage hospital staff accounts and access.</p></div>
      {canManage && <button className="primary-action" disabled={lookupLoading || !lookups.roles.length} onClick={() => setEditor({ staff: null })}>Add staff member</button>}
    </header>
    {notice && <div className="staff-alert staff-success" role="status">{notice}<button className="staff-dismiss" aria-label="Dismiss message" onClick={() => setNotice("")}>Dismiss</button></div>}
    {lookupError && <div className="staff-alert" role="alert">{lookupError} <button className="secondary-action" disabled={lookupLoading} onClick={() => setLookupRevision(value => value + 1)}>Retry options</button></div>}
    {canManage && !canReadRoles && <p className="staff-alert">Creating accounts and assigning roles requires <code>roles:read</code>. You can still edit details and manage account status.</p>}
    {!canManage && <p className="staff-muted">You have read-only access to staff accounts.</p>}
    <form className="staff-toolbar" onSubmit={event => { event.preventDefault(); setPage(1); setQuery({ ...filters }); setNotice(""); }}>
      <label className="staff-field">Search staff<input type="search" value={filters.search} onChange={event => setFilters(previous => ({ ...previous, search: event.target.value }))} placeholder="Name, email or phone" /></label>
      <label className="staff-field">Account status<select value={filters.status} onChange={event => setFilters(previous => ({ ...previous, status: event.target.value }))}>
        <option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option><option value="SUSPENDED">Suspended</option>
      </select></label>
      <button className="secondary-action">Apply filters</button>
      <button type="button" className="secondary-action" disabled={loading} onClick={() => setRevision(value => value + 1)}>Refresh</button>
    </form>
    <div className="staff-list" aria-busy={loading}>
      {loading ? <p className="staff-list-state" role="status">Loading staff accounts...</p> : error ? <div className="staff-list-state" role="alert"><p>{error}</p><button className="secondary-action" onClick={() => setRevision(value => value + 1)}>Retry staff list</button></div> : <>
        <div className="staff-list-heading"><h2>Staff accounts</h2><span>{result?.meta.total || 0} total</span></div>
        {!result?.data.length ? <p className="staff-list-state">No staff accounts match these filters.</p> : <div className="staff-table-scroll"><table className="staff-table">
          <thead><tr><th scope="col">Staff member</th><th scope="col">Contact</th><th scope="col">Role</th><th scope="col">Branch</th><th scope="col">Status</th>{canManage && <th scope="col">Actions</th>}</tr></thead>
          <tbody>{result.data.map(staff => <tr key={staff.id}>
            <td><strong>{staff.name}</strong>{staff.id === user.id && <small>You</small>}</td>
            <td><span>{staff.email || "No email"}</span><small>{staff.phone || "No phone"}</small></td>
            <td>{staff.role?.name?.replaceAll("_", " ") || "Unassigned"}</td>
            <td title={staff.branchId || ""}>{branchName(staff)}</td>
            <td><span className={`staff-status staff-status-${staff.status.toLowerCase()}`}>{staff.status.toLowerCase()}</span></td>
            {canManage && <td><div className="staff-row-actions">
              <button className="secondary-action" aria-label={`Edit ${staff.name}`} onClick={() => setEditor({ staff })}>Manage</button>
              {staff.id !== user.id && <button className="secondary-action" aria-label={`${staff.status === "ACTIVE" ? "Deactivate" : "Activate"} ${staff.name}`} onClick={() => { setStatusTarget(staff); setStatusError(""); }}>{staff.status === "ACTIVE" ? "Deactivate" : "Activate"}</button>}
            </div></td>}
          </tr>)}</tbody>
        </table></div>}
        <nav className="staff-pagination" aria-label="Staff list pagination">
          <span>Page {page} of {Math.max(1, result?.meta.totalPages || 0)}</span>
          <button className="secondary-action" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
          <button className="secondary-action" disabled={page >= (result?.meta.totalPages || 0)} onClick={() => setPage(value => value + 1)}>Next</button>
        </nav>
      </>}
    </div>
    <p className="staff-muted">Accounts are scoped to your hospital and permitted branch. Deactivate an account to revoke access while retaining its history.</p>
    {editor && <StaffEditor {...editor} user={user} {...lookups} onClose={() => setEditor(null)} onSaved={saved} />}
    {statusTarget && <StaffDialog title={`${statusTarget.status === "ACTIVE" ? "Deactivate" : "Activate"} staff account`} busy={statusBusy} onClose={() => setStatusTarget(null)}>
      <p>{statusTarget.status === "ACTIVE" ? `Deactivate ${statusTarget.name}? They will be signed out and unable to log in.` : `Allow ${statusTarget.name} to sign in again with their assigned role?`}</p>
      {statusError && <p className="staff-alert staff-error" role="alert">{statusError}</p>}
      <div className="staff-dialog-actions"><button className="secondary-action" disabled={statusBusy} onClick={() => setStatusTarget(null)}>Cancel</button><button className="primary-action" disabled={statusBusy} onClick={changeStatus}>{statusBusy ? "Saving..." : "Confirm status change"}</button></div>
    </StaffDialog>}
  </section>;
}
