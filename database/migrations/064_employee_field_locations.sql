BEGIN; DO $$ BEGIN
  IF current_database() IS DISTINCT FROM current_setting('ghhf.migration_target',true) THEN
    RAISE EXCEPTION 'Verified migration target required';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS employee_field_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name character varying(150) NOT NULL,
  address text NOT NULL,
  city character varying(100),
  state character varying(100),
  country character varying(100),
  pincode character varying(20),
  latitude double precision,
  longitude double precision,
  authorized_radius_meters integer DEFAULT 100,
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);
COMMIT;
