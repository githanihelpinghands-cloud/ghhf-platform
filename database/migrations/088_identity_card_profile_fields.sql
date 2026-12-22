BEGIN;
DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true)
      OR to_regclass('public.identity_cards') IS NULL THEN
    RAISE EXCEPTION 'Verified identity card migration target required';
  END IF;
END $guard$;
ALTER TABLE users ADD COLUMN date_of_birth date;
ALTER TABLE users ADD COLUMN residential_address text;
COMMIT;
