DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'A verified release database is required';
  END IF;
END
$guard$;
GRANT USAGE ON SEQUENCE public.broadcast_delivery_attempts_id_seq TO ghhf_broadcast_owner;
