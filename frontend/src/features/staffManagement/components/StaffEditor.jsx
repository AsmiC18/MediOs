import { useState } from "react";
import { staffService } from "../../../services/staffService.js";
import { authService } from "../../../services/authService.js";
import { availableBranches, canAssignRole } from "../staffAccess.js";
import StaffDialog from "./StaffDialog.jsx";

export default function StaffEditor({ staff, user, roles, branches, branchesReady, onClose, onSaved }) {
  const creating = !staff;
  const [record, setRecord] = useState(staff);
  const [details, setDetails] = useState({ name: staff?.name || "", email: staff?.email || "", phone: staff?.phone || "", password: "" });
  const [roleId, setRoleId] = useState(staff?.roleId || "");
  const [branchId, setBranchId] = useState(staff?.branchId || user.branchId || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const self = staff?.id === user.id;
  const roleOptions = roles.filter(role => canAssignRole(role, user));
  const branchOptions = availableBranches(branches, user);
  const field = event => setDetails(previous => ({ ...previous, [event.target.name]: event.target.value }));
  const run = async (operation, message, close = false) => {
    setBusy(true); setError(""); setSuccess("");
    try {
      await operation();
      onSaved(message); setSuccess(message);
      if (close) onClose();
    } catch (error) { setError(error.message || "Unable to save staff account."); }
    finally { setBusy(false); }
  };
  const roleSelect = <label className="staff-field">Role
    <select value={roleId} onChange={event => setRoleId(event.target.value)} required disabled={busy || !roleOptions.length}>
      <option value="">Select a role</option>
      {record && !roleOptions.some(role => role.id === record.roleId) && <option value={record.roleId} disabled>{record.role?.name || "Current role"} (current)</option>}
      {roleOptions.map(role => <option key={role.id} value={role.id}>{role.name.replaceAll("_", " ")}</option>)}
    </select>
  </label>;
  const branchSelect = <label className="staff-field">Branch
    <select value={branchId} onChange={event => setBranchId(event.target.value)} disabled={busy || !!user.branchId || !branchesReady}>
      {!user.branchId && <option value="">Hospital-wide access</option>}
      {branchId && !branchOptions.some(branch => branch.id === branchId) && <option value={branchId}>Current assigned branch</option>}
      {branchOptions.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
    </select>
  </label>;
  return <StaffDialog title={creating ? "Add staff member" : `Manage ${record.name}`} busy={busy} onClose={onClose}>
    <p className="staff-muted">{creating ? "Create a staff login for your hospital. Share the initial password securely with the staff member." : "Save each section separately. Role and branch changes revoke this staff member's existing sessions."}</p>
    {error && <p className="staff-alert staff-error" role="alert">{error}</p>}
    {success && <p className="staff-alert staff-success" role="status">{success}</p>}
    <form className="staff-editor-section" onSubmit={event => {
      event.preventDefault();
      run(async () => {
        if (creating) await staffService.create({ ...details, roleId, branchId });
        else {
          const updated = await staffService.update(staff.id, details);
          setRecord(updated);
          if (self) await authService.restore();
        }
      }, creating ? "Staff account created." : "Staff details saved.", creating);
    }}>
      <h3>Account details</h3>
      <fieldset disabled={busy} className="staff-fields">
        <label className="staff-field">Full name<input name="name" value={details.name} onChange={field} required minLength={2} autoComplete="name" /></label>
        <label className="staff-field">Email address<input name="email" type="email" value={details.email} onChange={field} required autoComplete="off" /></label>
        <label className="staff-field">Phone (optional)<input name="phone" type="tel" value={details.phone} onChange={field} autoComplete="tel" /></label>
        {creating && <label className="staff-field">Initial password<input name="password" type="password" value={details.password} onChange={field} minLength={8} required autoComplete="new-password" /><small>At least 8 characters.</small></label>}
        {creating && roleSelect}
        {creating && branchSelect}
      </fieldset>
      {creating && !roleOptions.length && <p className="staff-muted">No assignable roles are available. You need access to the role catalogue and the role's permissions.</p>}
      <button className="primary-action" disabled={busy || (creating && !roleOptions.some(role => role.id === roleId))}>
        {busy ? "Saving..." : creating ? "Create staff account" : "Save details"}
      </button>
    </form>
    {!creating && <>
      {self ? <p className="staff-alert">Ask another administrator to change your role, branch or account status.</p> : <>
        <form className="staff-editor-section" onSubmit={event => { event.preventDefault(); run(async () => {
          const result = await staffService.assignRole(staff.id, roleId);
          setRecord(previous => ({ ...previous, roleId: result.roleId, role: { name: result.roleName } }));
        }, "Role updated. The staff member must sign in again."); }}>
          <h3>Role assignment</h3>{roleSelect}
          {!roleOptions.length && <p className="staff-muted">Role assignment requires access to assignable roles.</p>}
          <button className="secondary-action" disabled={busy || roleId === record.roleId || !roleOptions.some(role => role.id === roleId)}>Save role</button>
        </form>
        <form className="staff-editor-section" onSubmit={event => { event.preventDefault(); run(async () => {
          await staffService.assignBranch(staff.id, branchId);
          setRecord(previous => ({ ...previous, branchId: branchId || null }));
        }, "Branch updated. The staff member must sign in again."); }}>
          <h3>Branch assignment</h3>{branchSelect}
          {user.branchId && <p className="staff-muted">Your account can only manage staff in its assigned branch.</p>}
          {!branchesReady && <p className="staff-muted">Branch changes require access to the branch catalogue.</p>}
          <button className="secondary-action" disabled={busy || !!user.branchId || !branchesReady || branchId === (record.branchId || "")}>Save branch</button>
        </form>
      </>}
    </>}
  </StaffDialog>;
}
