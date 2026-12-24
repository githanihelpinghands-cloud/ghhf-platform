BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- ============================================================
-- 1. Find and replace the MIME type CHECK constraint
--    (schema-qualified on both sides, idempotent)
-- ============================================================

DO $$
DECLARE
    v_constraint_name text;
BEGIN
    SELECT tc.constraint_name INTO v_constraint_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.check_constraints cc
      ON tc.constraint_schema = cc.constraint_schema
     AND tc.constraint_name = cc.constraint_name
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'member_kyc_documents'
      AND tc.constraint_type = 'CHECK'
      AND cc.check_clause LIKE '%mime_type%';

    IF v_constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.member_kyc_documents DROP CONSTRAINT %I', v_constraint_name);
    END IF;
END
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'member_kyc_documents'
          AND constraint_name = 'member_kyc_documents_mime_type_check'
          AND constraint_type = 'CHECK'
    ) THEN
        ALTER TABLE public.member_kyc_documents
            ADD CONSTRAINT member_kyc_documents_mime_type_check
            CHECK (mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp'));
    END IF;
END
$$;

-- ============================================================
-- 2. Update is_collection_image() to support WebP
--    with BYTEA-safe comparisons and dimension validation
--    JPEG and PNG behavior preserved from migration 043
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_collection_image(mime text, content bytea)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $f$
DECLARE
  size integer := octet_length(content);
  offset_at integer := 2;
  marker integer;
  segment_size integer;
  width bigint;
  height bigint;
  riff_size bigint;
  chunk_type bytea;
  chunk_size bigint;
  packed_value bigint;
BEGIN
  IF size NOT BETWEEN 64 AND 5242880 THEN RETURN false; END IF;

  -- PNG: validate signature and dimensions (preserved from migration 043)
  IF mime = 'image/png' THEN
    IF substring(content FROM 1 FOR 16) <> decode('89504e470d0a1a0a0000000d49484452', 'hex')
      OR substring(content FROM size - 11) <> decode('0000000049454e44ae426082', 'hex') THEN RETURN false; END IF;
    width := get_byte(content, 16)::bigint * 16777216 + get_byte(content, 17)::bigint * 65536
           + get_byte(content, 18)::bigint * 256 + get_byte(content, 19)::bigint;
    height := get_byte(content, 20)::bigint * 16777216 + get_byte(content, 21)::bigint * 65536
            + get_byte(content, 22)::bigint * 256 + get_byte(content, 23)::bigint;
    RETURN width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
  END IF;

  -- JPEG: validate signature and dimensions (preserved from migration 043)
  IF mime = 'image/jpeg' THEN
    IF substring(content FROM 1 FOR 3) <> decode('ffd8ff', 'hex')
       OR substring(content FROM size - 1) <> decode('ffd9', 'hex') THEN RETURN false; END IF;
    WHILE offset_at + 8 < size LOOP
      IF get_byte(content, offset_at) <> 255 THEN RETURN false; END IF;
      offset_at := offset_at + 1;
      marker := get_byte(content, offset_at);
      IF marker = 255 THEN offset_at := offset_at - 1; RETURN false; END IF;
      IF marker IN (0, 216, 217, 218) THEN RETURN false; END IF;
      segment_size := get_byte(content, offset_at + 1)::integer * 256 + get_byte(content, offset_at + 2)::integer;
      IF segment_size < 2 OR offset_at + segment_size >= size THEN RETURN false; END IF;
      IF marker IN (192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207) THEN
        height := get_byte(content, offset_at + 4)::bigint * 256 + get_byte(content, offset_at + 5)::bigint;
        width := get_byte(content, offset_at + 6)::bigint * 256 + get_byte(content, offset_at + 7)::bigint;
        RETURN segment_size >= 8 AND width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
      END IF;
      offset_at := offset_at + 1 + segment_size;
    END LOOP;
    RETURN false;
  END IF;

  -- WebP: validate RIFF container, WEBP signature, chunk type, and dimensions
  IF mime = 'image/webp' THEN
    -- Minimum size for VP8: RIFF(4)+size(4)+WEBP(4)+chunk(4)+chunksize(4)+tag(3)+startcode(3)+width(2)+height(2) = 30
    IF size < 30 THEN RETURN false; END IF;

    -- RIFF signature (0-based 0-3, 1-based 1-4)
    IF substring(content FROM 1 FOR 4) <> decode('52494646', 'hex') THEN RETURN false; END IF;

    -- WEBP signature (0-based 8-11, 1-based 9-12)
    IF substring(content FROM 9 FOR 4) <> decode('57454250', 'hex') THEN RETURN false; END IF;

    -- RIFF declared size (0-based 4-7, 1-based 5-8, little-endian) must equal file size - 8
    riff_size := get_byte(content, 4)::bigint
               + get_byte(content, 5)::bigint * 256
               + get_byte(content, 6)::bigint * 65536
               + get_byte(content, 7)::bigint * 16777216;
    IF riff_size <> (size - 8)::bigint THEN RETURN false; END IF;

    -- Chunk type (0-based 12-15, 1-based 13-16): VP8, VP8L, or VP8X
    chunk_type := substring(content FROM 13 FOR 4);
    IF chunk_type <> decode('56503820', 'hex')   -- "VP8 "
       AND chunk_type <> decode('5650384c', 'hex') -- "VP8L"
       AND chunk_type <> decode('56503858', 'hex') -- "VP8X"
    THEN RETURN false; END IF;

    -- Chunk size (0-based 16-19, 1-based 17-20, little-endian)
    chunk_size := get_byte(content, 16)::bigint
                + get_byte(content, 17)::bigint * 256
                + get_byte(content, 18)::bigint * 65536
                + get_byte(content, 19)::bigint * 16777216;
    -- Truncated: declared chunk larger than bytes available
    IF chunk_size + 20 > size::bigint THEN RETURN false; END IF;
    -- Inconsistent: file payload must be chunk_size plus optional even padding byte
    IF (size::bigint - 20) <> chunk_size AND (size::bigint - 20) <> chunk_size + 1 THEN RETURN false; END IF;
    -- RIFF declared size must also agree with chunk size
    IF riff_size <> 12 + chunk_size + (chunk_size % 2) THEN RETURN false; END IF;

    -- VP8 (lossy): minimum payload 10 bytes
    IF chunk_type = decode('56503820', 'hex') THEN
      IF chunk_size < 10 THEN RETURN false; END IF;
      IF size < 30 THEN RETURN false; END IF;
      IF get_byte(content, 23) <> 0x9d OR get_byte(content, 24) <> 0x01 OR get_byte(content, 25) <> 0x2a THEN
        RETURN false;
      END IF;
      width := ((get_byte(content, 27)::bigint * 256 + get_byte(content, 26)::bigint) & 16383) + 1;
      height := ((get_byte(content, 29)::bigint * 256 + get_byte(content, 28)::bigint) & 16383) + 1;
      RETURN width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
    END IF;

    -- VP8L (lossless): signature at 0-based 20 (1-based 21)
    --                   packed dimensions at 0-based 21-24 (1-based 22-25)
    IF chunk_type = decode('5650384c', 'hex') THEN
      IF chunk_size < 5 THEN RETURN false; END IF;
      IF size < 25 THEN RETURN false; END IF;
      IF get_byte(content, 20) <> 0x2f THEN RETURN false; END IF;
      packed_value := get_byte(content, 21)::bigint
                    + get_byte(content, 22)::bigint * 256
                    + get_byte(content, 23)::bigint * 65536
                    + get_byte(content, 24)::bigint * 16777216;
      width := (packed_value & 16383) + 1;
      height := ((packed_value >> 14) & 16383) + 1;
      RETURN width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
    END IF;

    -- VP8X (extended): canvas width-1 at 0-based 24-26 (1-based 25-27)
    --                   canvas height-1 at 0-based 27-29 (1-based 28-30)
    IF chunk_type = decode('56503858', 'hex') THEN
      IF chunk_size < 10 THEN RETURN false; END IF;
      IF size < 30 THEN RETURN false; END IF;
      width := get_byte(content, 24)::bigint
             + get_byte(content, 25)::bigint * 256
             + get_byte(content, 26)::bigint * 65536 + 1;
      height := get_byte(content, 27)::bigint
              + get_byte(content, 28)::bigint * 256
              + get_byte(content, 29)::bigint * 65536 + 1;
      RETURN width BETWEEN 32 AND 10000 AND height BETWEEN 32 AND 10000;
    END IF;

    RETURN false;
  END IF;

  RETURN false;
END
$f$;

COMMIT;
