BEGIN;
SET LOCAL lock_timeout = '5s';
DO $guard$
BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true)
      OR to_regclass('public.users') IS NULL THEN
    RAISE EXCEPTION 'Verified singleton migration target required';
  END IF;
  LOCK TABLE public.users IN SHARE MODE;
  IF (SELECT count(*) FROM public.users WHERE role_code='SUB_ADMIN') > 1 THEN
    RAISE EXCEPTION 'Singleton migration blocked: multiple SUB_ADMIN accounts exist';
  END IF;
END $guard$;
CREATE UNIQUE INDEX users_single_sub_admin_idx ON public.users (role_code)
  WHERE role_code='SUB_ADMIN';
COMMIT;
