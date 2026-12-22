export const kolkataToday = "(now() AT TIME ZONE 'Asia/Kolkata')::date";

export function availability(alias = "") {
  const s = alias ? alias + "." : "";
  return `CASE
    WHEN ${s}status <> 'ACTIVE' THEN 'CLOSED'
    WHEN ${s}scheme_key NOT IN ('BETI_PADHAO','SHAADI') OR
      (${s}eligibility_config->>'business_rules_version') IS DISTINCT FROM 'MASTER22-R7B' THEN 'CONFIGURATION_REQUIRED'
    WHEN ${s}ends_on < ${kolkataToday} THEN 'ENDED'
    WHEN ${s}starts_on > ${kolkataToday} THEN 'SCHEDULED'
    ELSE 'OPEN' END`;
}

export function benefitAmount(alias = "") {
  const s = alias ? alias + "." : "";
  return `COALESCE(${s}authorized_amount::text, CASE WHEN ${s}approved_at IS NOT NULL
    THEN NULLIF(${s}eligibility_config#>>'{admin_policy,benefit,amount}','') END)`;
}
