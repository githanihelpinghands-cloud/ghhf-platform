// Keep amounts as decimal strings across the JSON boundary. Use collection time, not review time.
export const collectionSummarySql = `
WITH owned AS (
  SELECT (collected_at AT TIME ZONE 'Asia/Kolkata')::date AS collected_day, status, amount
  FROM financial_collections
  WHERE collector_id = $1 AND status IN ('PENDING','VERIFIED','APPROVED','REJECTED')
), calendar AS (
  SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date - n AS dt
  FROM generate_series(0,29) AS n
), daily AS (
  SELECT dt::text AS period,
    COALESCE(sum(amount) FILTER (WHERE status='PENDING'),0)::text AS pending,
    COALESCE(sum(amount) FILTER (WHERE status='VERIFIED'),0)::text AS verified,
    COALESCE(sum(amount) FILTER (WHERE status='APPROVED'),0)::text AS approved,
    COALESCE(sum(amount) FILTER (WHERE status='REJECTED'),0)::text AS rejected
  FROM calendar LEFT JOIN owned ON collected_day=dt GROUP BY dt
)
SELECT count(*) AS "totalCount", COALESCE(sum(amount),0)::text AS "totalSubmitted",
  COALESCE(sum(amount) FILTER (WHERE status='PENDING'),0)::text AS "pendingAmount",
  COALESCE(sum(amount) FILTER (WHERE status='VERIFIED'),0)::text AS "verifiedAmount",
  COALESCE(sum(amount) FILTER (WHERE status='APPROVED'),0)::text AS "approvedAmount",
  COALESCE(sum(amount) FILTER (WHERE status='REJECTED'),0)::text AS "rejectedAmount",
  (SELECT json_agg(daily ORDER BY period) FROM daily) AS daily
FROM owned`;
