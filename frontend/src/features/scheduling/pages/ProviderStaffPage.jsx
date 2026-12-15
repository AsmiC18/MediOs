import { useEffect, useState } from "react";
import { useAuth } from "../../../context/AuthContext.jsx";
import { schedulingService } from "../../../services/schedulingService.js";
import { workforceService } from "../../../services/workforceService.js";
import StaffPicker from "../components/StaffPicker.jsx";
import SchedulingDialog from "../components/SchedulingDialog.jsx";
import "../scheduling.css";

function StaffLinkEditor({ resource,onClose,onSaved }) {
  const [staff,setStaff]=useState(resource.userId ? {id:resource.userId,name:resource.user?.name || resource.userId} : null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [unlink,setUnlink]=useState(false);
  const save=async userId => {
    setBusy(true);setError("");try{await workforceService.linkStaff(resource.id,userId);onSaved();onClose();}catch(error){setError(error.message);}finally{setBusy(false);}
  };
  return <SchedulingDialog title={`Staff link: ${resource.name}`} busy={busy} onClose={onClose}>
    <p className="scheduling-note">Link the doctor resource to the staff account whose roster and active leave should apply to future bookings. Existing appointments are not moved or cancelled.</p>
    {error && <p className="scheduling-error" role="alert">{error}</p>}
    {resource.status==="ACTIVE" ? <StaffPicker branchId={resource.branchId || ""} selected={staff} onSelect={setStaff} busy={busy} /> : <p>Only unlinking is available for this inactive resource.</p>}
    {unlink ? <section><p>Remove the staff link? This resource will no longer use that staff member's roster or leave checks for new bookings.</p><div className="scheduling-dialog-actions"><button className="secondary-action" disabled={busy} onClick={() => setUnlink(false)}>Keep staff link</button><button className="primary-action" disabled={busy} onClick={() => save(null)}>Confirm unlink</button></div></section> : <div className="scheduling-dialog-actions">
      {resource.userId && <button className="secondary-action" disabled={busy} onClick={() => setUnlink(true)}>Unlink staff</button>}
      <button className="primary-action" disabled={busy || !staff || staff.id===resource.userId || resource.status!=="ACTIVE"} onClick={() => save(staff.id)}>{busy ? "Saving..." : "Save staff link"}</button>
    </div>}
  </SchedulingDialog>;
}

export default function ProviderStaffPage() {
  const {user}=useAuth();
  const canManage=user.permissions.includes("scheduling:manage") && user.permissions.includes("users:read");
  const [resources,setResources]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);
  const [selected,setSelected]=useState(null);
  const [notice,setNotice]=useState("");
  useEffect(() => {
    let active=true;setLoading(true);setError("");
    schedulingService.resources({type:"DOCTOR"}).then(data => {if(active){if(!Array.isArray(data))throw new Error("Invalid doctor resource response.");setResources(data);}})
      .catch(error => {if(active)setError(error.message);}).finally(() => {if(active)setLoading(false);});
    return () => {active=false;};
  },[revision]);
  return <section className="connected-scheduling">
    <header className="patient-page-header"><div><h1>Doctor Staff Links</h1><p>Connect doctor resources to staff rosters and leave.</p></div><button className="secondary-action" disabled={loading} onClick={() => setRevision(value => value+1)}>Refresh doctor links</button></header>
    <p className="scheduling-note">One doctor resource per staff account. Only active staff in a compatible branch can be linked. Create doctor resources from Scheduling and staff accounts from Staff management.</p>
    {!canManage && <p className="scheduling-note">Changing links requires scheduling:manage and users:read.</p>}
    {notice && <p className="scheduling-notice" role="status">{notice}</p>}
    <section className="scheduling-calendar" aria-busy={loading}>
      {loading ? <p className="scheduling-state" role="status">Loading doctor staff links...</p> : error ? <div className="scheduling-state" role="alert"><p>{error}</p><button className="secondary-action" onClick={() => setRevision(value => value+1)}>Retry doctor links</button></div> : !resources.length ? <p className="scheduling-state">No doctor resources configured. Add a doctor resource from Scheduling first.</p> : <div className="scheduling-grid-scroll"><table className="workforce-table"><thead><tr><th scope="col">Doctor resource</th><th scope="col">Status</th><th scope="col">Linked staff</th><th scope="col">Branch scope</th>{canManage && <th scope="col">Action</th>}</tr></thead><tbody>
        {resources.map(resource => <tr key={resource.id}><td>{resource.name}</td><td>{resource.status.toLowerCase()}</td><td>{resource.user?.name || resource.userId || "Not linked"}</td><td className="workforce-id">{resource.branchId || "Hospital-wide"}</td>{canManage && <td><button className="secondary-action" disabled={resource.status!=="ACTIVE" && !resource.userId} aria-label={`Manage staff link for ${resource.name}`} onClick={() => setSelected(resource)}>Manage link</button></td>}</tr>)}
      </tbody></table></div>}
    </section>
    {selected && <StaffLinkEditor resource={selected} onClose={() => setSelected(null)} onSaved={() => {setNotice("Doctor staff link saved.");setRevision(value => value+1);}} />}
  </section>;
}
