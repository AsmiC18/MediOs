import AppointmentBlock from "./AppointmentBlock.jsx";
import { dateLabel, eventsForDay } from "../schedulingData.js";

export default function CalendarView({ view, date, days, appointments, onSelect }) {
  if (view === "day") return <div className="scheduling-day-agenda">
    {!appointments.length && <p>No appointments in this date range.</p>}
    {appointments.map(appointment => <AppointmentBlock key={appointment.id} appointment={appointment} onSelect={onSelect} />)}
  </div>;
  return <div className="scheduling-grid-scroll"><div className="scheduling-calendar-grid" aria-label={`${view} appointment calendar`}>
    {days.map(day => {
      const events = eventsForDay(appointments, day);
      return <section key={day} className={`scheduling-calendar-day ${view === "month" && day.slice(0,7) !== date.slice(0,7) ? "outside-month" : ""}`}>
        <h3>{new Date(`${day}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" })}, {dateLabel(day)}</h3>
        {events.map(appointment => <AppointmentBlock key={appointment.id} appointment={appointment} onSelect={onSelect} />)}
        {!events.length && <small>No appointments</small>}
      </section>;
    })}
  </div></div>;
}
