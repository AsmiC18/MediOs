import { patientName } from "../../patientCrm/patientData.js";
import { dateKey, statusLabel, timeLabel } from "../schedulingData.js";

const AppointmentBlock = ({ appointment, onSelect }) => {
  return <button type="button" className={`scheduling-appointment ${appointment.status}`} onClick={() => onSelect(appointment.id)} aria-label={`Open appointment for ${patientName(appointment.patient)} at ${timeLabel(appointment.startAt)}`}>
    <strong>{timeLabel(appointment.startAt)} – {timeLabel(appointment.endAt)} · {patientName(appointment.patient)}</strong>
    {dateKey(appointment.startAt) !== dateKey(appointment.endAt) && <small>{dateKey(appointment.startAt)} to {dateKey(appointment.endAt)}</small>}
    <span>{statusLabel(appointment.status)}</span>
    <small>{appointment.resources.map(link => link.resource.name).join(" · ")}</small>
  </button>;
};

export default AppointmentBlock;
