import { useState } from "react";
import { useAuth } from "../../../context/AuthContext.jsx";
import { schedulingService } from "../../../services/schedulingService.js";
import SchedulingDialog from "./SchedulingDialog.jsx";

export default function ResourceEditor({ branches, onSaved, onClose }) {
  const { user } = useAuth();
  const [form, setForm] = useState({ name: "", type: "DOCTOR", description: "", branchId: user.branchId || "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const change = event => setForm(previous => ({ ...previous, [event.target.name]: event.target.value }));
  return <SchedulingDialog title="Add scheduling resource" busy={busy} onClose={onClose}>
    <p className="scheduling-note">Create a doctor, room, equipment or operating-theatre resource that can be reserved for appointments.</p>
    {error && <p className="scheduling-error" role="alert">{error}</p>}
    <form onSubmit={async event => {
      event.preventDefault(); setBusy(true); setError("");
      try {
        if (!form.name.trim()) throw new Error("Resource name is required.");
        await schedulingService.createResource({ name: form.name.trim(), type: form.type, description: form.description.trim(), ...(form.branchId ? { branchId: form.branchId } : {}) });
        onSaved(); onClose();
      } catch (error) { setError(error.message); }
      finally { setBusy(false); }
    }}><fieldset className="scheduling-fieldset" disabled={busy}><div className="scheduling-form-grid">
      <label className="scheduling-field">Resource name<input name="name" value={form.name} onChange={change} required /></label>
      <label className="scheduling-field">Resource type<select name="type" aria-label="Resource type" value={form.type} onChange={change}><option value="DOCTOR">Doctor</option><option value="ROOM">Room</option><option value="EQUIPMENT">Equipment</option><option value="OPERATION_THEATRE">Operating theatre</option></select></label>
      {!user.branchId && <label className="scheduling-field">Resource branch<select name="branchId" aria-label="Resource branch" value={form.branchId} onChange={change}><option value="">Hospital-wide</option>{branches.filter(branch => branch.isActive).map(branch => <option value={branch.id} key={branch.id}>{branch.name}</option>)}</select></label>}
      <label className="scheduling-field">Description<input name="description" value={form.description} onChange={change} /></label>
    </div><div className="scheduling-dialog-actions"><button type="button" className="secondary-action" onClick={onClose}>Cancel</button><button className="primary-action">{busy ? "Saving..." : "Create resource"}</button></div></fieldset></form>
  </SchedulingDialog>;
}
