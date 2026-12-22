CREATE OR REPLACE FUNCTION public.is_collection_image(mime text, content bytea)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $f$
DECLARE
  size integer := octet_length(content);
  offset_at integer := 2;
  marker integer;
  segment_size integer;
  width bigint;
  height bigint;
BEGIN
  IF size NOT BETWEEN 64 AND 5242880 THEN RETURN false; END IF;
  IF mime='image/png' THEN
    IF substring(content FROM 1 FOR 16)<>decode('89504e470d0a1a0a0000000d49484452','hex')
      OR substring(content FROM size-11)<>decode('0000000049454e44ae426082','hex') THEN RETURN false; END IF;
    width := get_byte(content,16)::bigint*16777216+get_byte(content,17)*65536+get_byte(content,18)*256+get_byte(content,19);
    height := get_byte(content,20)::bigint*16777216+get_byte(content,21)*65536+get_byte(content,22)*256+get_byte(content,23);
    RETURN width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
  END IF;
  IF mime<>'image/jpeg' OR substring(content FROM 1 FOR 3)<>decode('ffd8ff','hex')
     OR substring(content FROM size-1)<>decode('ffd9','hex') THEN RETURN false; END IF;
  WHILE offset_at+8<size LOOP
    IF get_byte(content,offset_at)<>255 THEN RETURN false; END IF;
    offset_at:=offset_at+1;
    marker:=get_byte(content,offset_at);
    IF marker=255 THEN offset_at:=offset_at-1; RETURN false; END IF;
    IF marker IN (0,216,217,218) THEN RETURN false; END IF;
    segment_size:=get_byte(content,offset_at+1)*256+get_byte(content,offset_at+2);
    IF segment_size<2 OR offset_at+segment_size>=size THEN RETURN false; END IF;
    IF marker IN (192,193,194,195,197,198,199,201,202,203,205,206,207) THEN
      height:=get_byte(content,offset_at+4)*256+get_byte(content,offset_at+5);
      width:=get_byte(content,offset_at+6)*256+get_byte(content,offset_at+7);
      RETURN segment_size>=8 AND width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
    END IF;
    offset_at:=offset_at+1+segment_size;
  END LOOP;
  RETURN false;
END
$f$;
