export const patientName = patient => [patient.firstName, patient.lastName].filter(Boolean).join(" ");
export const displayGender = gender => ({ MALE: "Male", FEMALE: "Female", OTHER: "Other", PREFER_NOT_TO_SAY: "Prefer not to say" }[gender] || "Not recorded");
export const dateLabel = value => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleDateString("en-IN") : "Not recorded";
export const dateTimeLabel = value => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleString("en-IN") : "Not recorded";
export function ageLabel(dateOfBirth, today = new Date()) {
  if (!dateOfBirth) return "Not recorded";
  const birth = new Date(dateOfBirth);
  if (Number.isNaN(birth.getTime()) || birth > today) return "Not recorded";
  let age = today.getFullYear() - birth.getUTCFullYear();
  if (today.getMonth() < birth.getUTCMonth() || (today.getMonth() === birth.getUTCMonth() && today.getDate() < birth.getUTCDate())) age--;
  return String(age);
}
export function patientFormValues(patient = {}) {
  return {
    firstName: patient.firstName || "", lastName: patient.lastName || "", phone: patient.phone || "",
    email: patient.email || "", dateOfBirth: patient.dateOfBirth?.slice(0, 10) || "", gender: patient.gender || "",
    abhaId: patient.abhaId || "", allergies: (patient.allergies || []).join(", "),
    chronicConditions: (patient.chronicConditions || []).join(", "),
    emergencyContacts: Array.isArray(patient.emergencyContacts) ? patient.emergencyContacts.map(contact => ({ ...contact })) : [],
  };
}
const list = text => [...new Set(text.split(",").map(value => value.trim()).filter(Boolean))];
export function patientPayload(form, { creating = true, branchId = "", original = {} } = {}) {
  if (form.firstName.trim().length < 2) throw new Error("First name must contain at least two characters.");
  if (!/^(?:\+?91|0)?[6-9]\d{9}$/.test(form.phone.replace(/[\s()-]/g, ""))) throw new Error("Enter a valid Indian mobile number, optionally prefixed with +91.");
  if (form.dateOfBirth && form.dateOfBirth > new Date().toLocaleDateString("en-CA")) throw new Error("Date of birth cannot be in the future.");
  const contacts = form.emergencyContacts.map(contact => ({ name: contact.name.trim(), phone: contact.phone.trim(), relationship: contact.relationship?.trim() || "" }));
  if (contacts.some(contact => !contact.name || !contact.phone)) throw new Error("Each emergency contact needs a name and phone number, or remove the empty contact.");
  const data = { firstName: form.firstName.trim(), lastName: form.lastName.trim(), phone: form.phone.trim(),
    allergies: list(form.allergies), chronicConditions: list(form.chronicConditions), emergencyContacts: contacts, abhaId: form.abhaId.trim(),
    ...(!creating || form.email.trim() ? { email: form.email.trim() || null } : {}),
    ...(!creating || form.dateOfBirth ? { dateOfBirth: form.dateOfBirth || null } : {}),
    ...(!creating || form.gender ? { gender: form.gender || null } : {}),
    ...(creating && branchId ? { branchId } : {}),
  };
  // Patch only changed fields; do not overwrite values the form did not change.
  if (!creating) {
    const previous = patientPayload(patientFormValues(original), { creating: true });
    return Object.fromEntries(Object.entries(data).filter(([key, value]) => JSON.stringify(value ?? null) !== JSON.stringify(previous[key] ?? null)));
  }
  return data;
}
