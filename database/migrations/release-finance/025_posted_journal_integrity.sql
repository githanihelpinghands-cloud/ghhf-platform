DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target', true)
     OR EXISTS (SELECT FROM public.feature_flags WHERE enabled)
     OR NOT EXISTS (
       SELECT FROM public.financial_settings
       WHERE id = 1 AND NOT internal_finance_enabled AND NOT live_finance_enabled
     ) THEN
    RAISE EXCEPTION 'A verified, locked release database is required';
  END IF;
END
$guard$;

CREATE FUNCTION public.finance_journal_lifecycle_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $function$
DECLARE
  donation record;
  required_credit text;
  total_credit numeric;
  valid_credit numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'POSTED' THEN
      RAISE EXCEPTION 'Posted financial journals are immutable' USING ERRCODE = '23514';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.status <> 'POSTED' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Create the journal in draft before posting' USING ERRCODE = '23514';
  END IF;
  IF OLD.status = 'POSTED' THEN
    RETURN NEW;
  END IF;

  SELECT d.campaign_id, c.fund_classification, t.amount INTO donation
  FROM public.financial_transactions t
  JOIN public.financial_donations d ON d.id = t.donation_id
  JOIN public.donation_campaigns c ON c.id = d.campaign_id
  WHERE t.id = NEW.transaction_id AND t.record_type = 'DONATION'
  FOR SHARE OF t, d, c;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  required_credit := CASE donation.fund_classification
    WHEN 'RESTRICTED' THEN '2002'
    WHEN 'UNRESTRICTED' THEN '4003'
  END;
  IF required_credit IS NULL THEN
    RAISE EXCEPTION 'Campaign fund classification is required' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(sum(l.amount), 0),
         COALESCE(sum(l.amount) FILTER (
           WHERE a.active AND a.code = required_credit AND
             a.account_type = CASE required_credit WHEN '2002' THEN 'LIABILITY' ELSE 'DONATION_INCOME' END
         ), 0)
  INTO total_credit, valid_credit
  FROM public.financial_journal_lines l
  JOIN public.financial_accounts a ON a.id = l.account_id
  WHERE l.journal_id = NEW.id AND l.side = 'CREDIT';
  IF total_credit <> donation.amount OR valid_credit <> total_credit THEN
    RAISE EXCEPTION 'Campaign credit does not match approved fund classification' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER finance_journal_lifecycle_guard
BEFORE INSERT OR UPDATE OF status OR DELETE ON public.financial_journals
FOR EACH ROW EXECUTE FUNCTION public.finance_journal_lifecycle_guard();

CREATE OR REPLACE FUNCTION public.prevent_posted_journal_line_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $function$
DECLARE
  journal record;
  journal_ids uuid[];
BEGIN
  CASE TG_OP
    WHEN 'INSERT' THEN journal_ids := ARRAY[NEW.journal_id];
    WHEN 'DELETE' THEN journal_ids := ARRAY[OLD.journal_id];
    ELSE journal_ids := ARRAY[OLD.journal_id, NEW.journal_id];
  END CASE;
  FOR journal IN
    SELECT status FROM public.financial_journals
    WHERE id = ANY(journal_ids) ORDER BY id FOR UPDATE
  LOOP
    IF journal.status = 'POSTED' THEN
      RAISE EXCEPTION 'Posted financial journal lines are immutable' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$function$;

DROP TRIGGER financial_posted_journal_line_immutable ON public.financial_journal_lines;
CREATE TRIGGER financial_posted_journal_line_immutable
BEFORE INSERT OR UPDATE OR DELETE ON public.financial_journal_lines
FOR EACH ROW EXECUTE FUNCTION public.prevent_posted_journal_line_mutation();
