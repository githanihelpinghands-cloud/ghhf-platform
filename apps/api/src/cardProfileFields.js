export function validBirthDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  const date = new Date(value+"T00:00:00Z");
  const today = new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Kolkata"}).format(new Date());
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value && value <= today;
}
