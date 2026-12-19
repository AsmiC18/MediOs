import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../../../context/AuthContext.jsx";
import { opdService } from "../../../../services/opdService.js";
import { schedulingService } from "../../../../services/schedulingService.js";
import {
  ActionDialog,
  BranchField,
  LoadState,
  useBranches,
} from "../../../operations/OperationsShared.jsx";
import {
  instant,
  label,
  personName,
  utcDay,
} from "../../../operations/operationsData.js";
import SchedulingDialog from "../../../scheduling/components/SchedulingDialog.jsx";
import {
  actionLabels,
  actionsForEntry,
  activeQueueStates,
  eligibleAppointments,
  linkedAppointmentChanged,
  orderQueue,
  queueStates,
  queueWindow,
  resourceNames,
} from "../opdData.js";

function CheckInDialog({ date, branchId, preferredId, onSaved, onClose }) {
  const [appointments, setAppointments] = useState([]);
  const [entries, setEntries] = useState([]);
  const [appointmentId, setAppointmentId] = useState(preferredId || "");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const window = queueWindow(date);
    Promise.all([
      schedulingService.appointments({ ...window, branchId }),
      opdService.list({ date, branchId }),
    ])
      .then(([appointments, entries]) => {
        if (!Array.isArray(appointments) || !Array.isArray(entries))
          throw new Error("Invalid check-in options.");
        if (active) {
          setAppointments(appointments);
          setEntries(entries);
        }
      })
      .catch((error) => {
        if (active) setError(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date, branchId, revision]);
  const eligible = eligibleAppointments(appointments, entries, date);
  const visible = eligible.filter((appointment) =>
    `${personName(appointment.patient)} ${appointment.patient?.phone || ""} ${resourceNames(appointment)}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const selected = eligible.find(
    (appointment) => appointment.id === appointmentId,
  );
  return (
    <ActionDialog
      title="Check in for OPD"
      onClose={onClose}
      submitLabel="Confirm check-in"
      disabled={loading || !!error || !selected}
      onSubmit={async () => {
        if (!selected)
          throw new Error("Choose an eligible scheduled appointment.");
        const entry = await opdService.checkIn(selected.id);
        onSaved(`Patient checked in. Queue token ${entry.tokenNumber}.`, entry);
      }}
    >
      <p>
        Queue date: {date} (UTC appointment date). Check-in creates a waiting
        token for an existing appointment.
      </p>
      <p>
        For a walk-in patient, register the patient and book an appointment in
        Scheduling first.
      </p>
      <LoadState
        loading={loading}
        error={error}
        retry={() => setRevision((value) => value + 1)}
      >
        <label className="scheduling-field">
          Search appointments
          <input
            value={search}
            placeholder="Patient name, phone or doctor"
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="scheduling-patient-results">
          {visible.map((appointment) => (
            <button
              type="button"
              className="secondary-action"
              aria-pressed={appointmentId === appointment.id}
              key={appointment.id}
              onClick={() => setAppointmentId(appointment.id)}
            >
              {personName(appointment.patient)} · {instant(appointment.startAt)}{" "}
              IST · {resourceNames(appointment)}
            </button>
          ))}
        </div>
        {!visible.length && (
          <p>
            No eligible appointments match. Already checked-in, completed and
            no-show appointments are excluded.
          </p>
        )}
        {selected && (
          <p>
            Selected: {personName(selected.patient)} ·{" "}
            {instant(selected.startAt)} IST
          </p>
        )}
        {preferredId &&
          !eligible.some((appointment) => appointment.id === preferredId) && (
            <p>
              The appointment selected in Scheduling is no longer eligible for
              this queue. Refresh options or choose another appointment.
            </p>
          )}
        <button
          type="button"
          className="secondary-action"
          onClick={() => setRevision((value) => value + 1)}
        >
          Refresh appointment options
        </button>
      </LoadState>
    </ActionDialog>
  );
}

function QueueAction({ action, onSaved, onClose }) {
  const { entry, kind } = action;
  const [priority, setPriority] = useState(entry.priority);
  return (
    <ActionDialog
      title={kind === "priority" ? "Change queue priority" : actionLabels[kind]}
      onClose={onClose}
      submitLabel="Confirm action"
      onSubmit={async () => {
        const updated =
          kind === "priority"
            ? await opdService.priority(entry.id, priority)
            : await opdService[kind](entry.id);
        onSaved(
          kind === "priority"
            ? "Queue priority updated."
            : `${actionLabels[kind]} saved.`,
          updated,
        );
      }}
    >
      <p>
        Token {entry.tokenNumber} · {personName(entry.patient)}
      </p>
      {kind === "priority" ? (
        <label className="scheduling-field">
          Priority
          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
          >
            <option value="NORMAL">Normal</option>
            <option value="URGENT">Urgent</option>
          </select>
        </label>
      ) : (
        <p>Current queue status: {label(entry.status)}.</p>
      )}
      {kind === "complete" && (
        <p>This completes the queue visit and its scheduled appointment.</p>
      )}
      {kind === "noShow" && (
        <p className="operations-warning">
          This closes the queue entry and marks its scheduled appointment as
          no-show.
        </p>
      )}
      {kind === "cancel" && (
        <p className="operations-warning">
          This cancels the queue token only and preserves the appointment’s
          current status. A scheduled appointment can be checked in again with a
          new token.
        </p>
      )}
    </ActionDialog>
  );
}

function QueueDetails({ id, onClose }) {
  const { user } = useAuth();
  const [entry, setEntry] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setEntry(null);
    setError("");
    opdService
      .get(id)
      .then((value) => {
        if (active) setEntry(value);
      })
      .catch((error) => {
        if (active) setError(error.message);
      });
    return () => {
      active = false;
    };
  }, [id, revision]);
  return (
    <SchedulingDialog title="OPD visit details" busy={false} onClose={onClose}>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button
            className="secondary-action"
            onClick={() => setRevision((value) => value + 1)}
          >
            Retry visit
          </button>
        </p>
      ) : !entry ? (
        <p role="status">Loading visit…</p>
      ) : (
        <>
          <h3>
            Token {entry.tokenNumber} · {personName(entry.patient)}
          </h3>
          <p>
            {label(entry.status)} · {label(entry.priority)} priority
          </p>
          <p>Queue date: {entry.queueDate.slice(0, 10)} (UTC)</p>
          <p>
            Appointment: {instant(entry.appointment.startAt)} IST ·{" "}
            {label(entry.appointment.status)}
          </p>
          <p>Doctor / resources: {resourceNames(entry.appointment)}</p>
          <p>Reason: {entry.appointment.reason || "Not recorded"}</p>
          <dl className="scheduling-details">
            {[
              ["checkedInAt", "Checked in"],
              ["calledAt", "Called"],
              ["consultationStartedAt", "Consultation started"],
              ["completedAt", "Completed"],
              ["noShowAt", "No-show recorded"],
            ].map(([key, title]) => (
              <div key={key}>
                <dt>{title} (IST)</dt>
                <dd>{instant(entry[key])}</dd>
              </div>
            ))}
          </dl>
          {user.permissions.includes("patients:read") && (
            <Link onClick={onClose} to={`/staff/patients/${entry.patientId}`}>
              Open patient profile
            </Link>
          )}
        </>
      )}
    </SchedulingDialog>
  );
}

export default function LiveQueueBoardPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const lookups = useBranches();
  const canManage = user.permissions.includes("opd:manage");
  const canReadScheduling = user.permissions.includes("scheduling:read");
  const [date, setDate] = useState(utcDay);
  const [branchId, setBranchId] = useState(user.branchId || "");
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [scope, setScope] = useState("active");
  const [checkIn, setCheckIn] = useState(null);
  const [action, setAction] = useState(null);
  const [details, setDetails] = useState(null);
  const lastKey = useRef(null);
  const refresh = () => setRevision((value) => value + 1);
  const saved = (message, entry) => {
    setNotice(message);
    setSearch("");
    setPriority("");
    setStatus("");
    setScope(activeQueueStates.includes(entry.status) ? "active" : "closed");
    setDate(entry.queueDate.slice(0, 10));
    refresh();
  };
  useEffect(() => {
    const intent = location.state;
    if (intent?.checkInAppointmentId && canManage && canReadScheduling) {
      try {
        queueWindow(intent.queueDate);
        setDate(intent.queueDate);
        setBranchId(user.branchId || intent.branchId || "");
        setCheckIn({ preferredId: intent.checkInAppointmentId });
      } catch {
        setNotice(
          "The appointment date could not be read. Select a queue date before checking in.",
        );
      }
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [
    location.state,
    location.pathname,
    user.branchId,
    canManage,
    canReadScheduling,
    navigate,
  ]);
  useEffect(() => {
    let active = true;
    const key = `${date}:${branchId}`;
    if (lastKey.current !== key) {
      setLoading(true);
      setEntries([]);
      lastKey.current = key;
    }
    setRefreshing(true);
    setError("");
    opdService
      .list({ date, branchId })
      .then((value) => {
        if (!Array.isArray(value))
          throw new Error("Invalid OPD queue response.");
        if (active) {
          setEntries(orderQueue(value));
          setLastUpdated(new Date().toISOString());
        }
      })
      .catch((error) => {
        if (active) setError(error.message);
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      });
    return () => {
      active = false;
    };
  }, [date, branchId, revision]);
  useEffect(() => {
    if (action || checkIn || details) return;
    const timer = setTimeout(() => {
      if (document.visibilityState === "visible") refresh();
    }, 20000);
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [date, branchId, revision, action, checkIn, details]);
  const filtered = entries.filter(
    (entry) =>
      (scope === "all" ||
        (scope === "active") === activeQueueStates.includes(entry.status)) &&
      (!status || entry.status === status) &&
      (!priority || entry.priority === priority) &&
      `${entry.tokenNumber} ${personName(entry.patient)} ${entry.patient?.phone || ""} ${resourceNames(entry.appointment)}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const disabled = loading || refreshing || !!error;
  return (
    <div className="connected-operations">
      <header className="patient-page-header">
        <div>
          <h1>OPD patient queue</h1>
          <p>Check in appointments and track patients through consultation.</p>
        </div>
        {canManage && (
          <button
            className="primary-action"
            disabled={disabled || !canReadScheduling}
            onClick={() => setCheckIn({})}
          >
            Check in appointment
          </button>
        )}
      </header>
      <p>
        Queue dates use the appointment’s UTC start date; timestamps display in
        IST. Tokens are assigned across the hospital for each queue date, with
        urgent patients first.
      </p>
      <p>
        Refreshes every 20 seconds while visible and no dialog is open.
        {lastUpdated && ` Last updated: ${instant(lastUpdated)} IST.`}
        {refreshing && " Refreshing…"}
      </p>
      {notice && <p role="status">{notice}</p>}
      {lookups.error && (
        <p role="alert">
          {lookups.error}{" "}
          <button className="secondary-action" onClick={lookups.retry}>
            Retry branches
          </button>
        </p>
      )}
      {canManage && !canReadScheduling && (
        <p>
          Check-in requires access to Scheduling to select an appointment. You
          can still manage existing queue entries.
        </p>
      )}
      <div className="operations-toolbar">
        <label className="scheduling-field">
          Queue date (UTC)
          <input
            type="date"
            value={date}
            onChange={(event) => {
              if (event.target.value) setDate(event.target.value);
            }}
          />
        </label>
        <BranchField
          branches={lookups.branches}
          value={branchId}
          onChange={setBranchId}
        />
        <label className="scheduling-field">
          Search queue
          <input
            value={search}
            placeholder="Token, patient or doctor"
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="scheduling-field">
          Visit list
          <select
            value={scope}
            onChange={(event) => {
              setScope(event.target.value);
              setStatus("");
            }}
          >
            <option value="active">Active visits</option>
            <option value="closed">Closed visits</option>
            <option value="all">All visits</option>
          </select>
        </label>
        <label className="scheduling-field">
          Queue status
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setScope("all");
            }}
          >
            <option value="">All statuses</option>
            {queueStates.map((value) => (
              <option key={value} value={value}>
                {label(value)}
              </option>
            ))}
          </select>
        </label>
        <label className="scheduling-field">
          Queue priority
          <select
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
          >
            <option value="">All priorities</option>
            <option value="URGENT">Urgent</option>
            <option value="NORMAL">Normal</option>
          </select>
        </label>
        <button
          className="secondary-action"
          disabled={refreshing}
          onClick={refresh}
        >
          Refresh queue
        </button>
      </div>
      <LoadState loading={loading} error={error} retry={refresh}>
        <div className="operations-summary">
          {[
            ["WAITING", "Waiting"],
            ["CALLED", "Called"],
            ["IN_CONSULTATION", "In consultation"],
            ["COMPLETED", "Completed"],
          ].map(([value, title]) => (
            <span key={value}>
              {title}:{" "}
              {entries.filter((entry) => entry.status === value).length}
            </span>
          ))}
        </div>
        {!filtered.length && (
          <p>No queue visits match this date and filters.</p>
        )}
        <div className="operations-grid">
          {filtered.map((entry) => (
            <article className="operations-card" key={entry.id}>
              <h2>Token {entry.tokenNumber}</h2>
              <h3>{personName(entry.patient)}</h3>
              <span className={`operations-badge ${entry.priority}`}>
                {label(entry.priority)} priority
              </span>
              <p>{label(entry.status)}</p>
              <p>{resourceNames(entry.appointment)}</p>
              <p>Appointment: {instant(entry.appointment.startAt)} IST</p>
              <p>Checked in: {instant(entry.checkedInAt)} IST</p>
              {activeQueueStates.includes(entry.status) &&
                linkedAppointmentChanged(entry) && (
                  <p className="operations-warning">
                    Linked appointment was closed or moved to another queue
                    date. Cancel this token; a scheduled appointment can then
                    check in under its current date.
                  </p>
                )}
              <div className="operations-actions">
                <button
                  className="secondary-action"
                  disabled={refreshing}
                  onClick={() => setDetails(entry.id)}
                >
                  View visit
                </button>
                {canManage && (
                  <>
                    {actionsForEntry(entry).map((kind) => (
                      <button
                        className={
                          ["call", "start", "complete"].includes(kind)
                            ? "primary-action"
                            : "secondary-action"
                        }
                        disabled={disabled}
                        key={kind}
                        onClick={() => setAction({ entry, kind })}
                      >
                        {actionLabels[kind]}
                      </button>
                    ))}
                    {activeQueueStates.includes(entry.status) &&
                      !linkedAppointmentChanged(entry) && (
                        <button
                          className="secondary-action"
                          disabled={disabled}
                          onClick={() => setAction({ entry, kind: "priority" })}
                        >
                          Change priority
                        </button>
                      )}
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      </LoadState>
      {checkIn && (
        <CheckInDialog
          date={date}
          branchId={branchId}
          {...checkIn}
          onSaved={saved}
          onClose={() => setCheckIn(null)}
        />
      )}
      {action && (
        <QueueAction
          action={action}
          onSaved={saved}
          onClose={() => setAction(null)}
        />
      )}
      {details && (
        <QueueDetails id={details} onClose={() => setDetails(null)} />
      )}
    </div>
  );
}
