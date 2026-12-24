-- SQL tests for public.is_collection_image()
-- Run AFTER applying migration 134_agent_photograph_webp.sql
-- Usage: psql -d <database> -v ON_ERROR_STOP=1 -f 134_agent_photograph_webp_tests.sql
-- All tests use ASSERT; any failure aborts with a visible error.

DO $$
BEGIN
  RAISE NOTICE '=== Starting is_collection_image tests ===';
END $$;

-- ============================================================
-- POSITIVE TESTS
-- ============================================================

-- Test 1: Valid PNG (32x32) — preserved 043 behavior
DO $$
DECLARE
  png bytea := decode(
    '89504e470d0a1a0a' ||  -- PNG signature (8 bytes)
    '0000000d' ||            -- IHDR length (4 bytes)
    '49484452' ||            -- "IHDR" (4 bytes)
    '00000020' ||            -- width = 32 (4 bytes, big-endian)
    '00000020' ||            -- height = 32 (4 bytes, big-endian)
    '0802000000' ||          -- bit depth, color type, compression, filter, interlace (5 bytes)
    '00000000' ||            -- CRC (4 bytes)
    '00000000000000000000000000000000000000000000000000000000' ||  -- padding
    '0000000049454e44ae426082',  -- IEND chunk (12 bytes)
    'hex');
BEGIN
  ASSERT octet_length(png) >= 64, 'PNG fixture must be at least 64 bytes, got ' || octet_length(png);
  ASSERT public.is_collection_image('image/png', png) = true,
    'Valid 32x32 PNG should return true';
  RAISE NOTICE 'PASS: Valid PNG (32x32)';
END $$;

-- Test 2: Valid JPEG (32x32) — preserved 043 behavior
DO $$
DECLARE
  jpeg bytea := decode(
    'ffd8ffe0' ||
    '00104a46494600010100000100010000' ||
    'ffdb004300' ||
    '030202020202030202020303030304060404040404080606050609080a0a090809090a0c0f0c0a0b0e0b09090d110d0e0f101011100a0c12131210130f101010' ||
    'ffc0000b080020002001011100' ||
    'ffc40014000100000000000000000000000000000000' ||
    'ffda0008010100003f00' ||
    '00' ||
    '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000' ||
    'ffd9',
    'hex');
BEGIN
  ASSERT octet_length(jpeg) >= 64, 'JPEG fixture must be at least 64 bytes, got ' || octet_length(jpeg);
  ASSERT public.is_collection_image('image/jpeg', jpeg) = true,
    'Valid 32x32 JPEG should return true';
  RAISE NOTICE 'PASS: Valid JPEG (32x32)';
END $$;

-- Test 3: Valid WebP VP8 (32x32) — lossy
-- WebP VP8 layout (0-based offsets):
--   0-3: RIFF, 4-7: size-8, 8-11: WEBP, 12-15: "VP8 ", 16-19: chunk size
--   20-22: frame tag (3 bytes), 23-25: start code (9D 01 2A)
--   26-27: width (little-endian, 14 bits + scale), 28-29: height (little-endian, 14 bits + scale)
--   30+: padding
DO $$
DECLARE
  webp_vp8 bytea := decode(
    '524946463800000057454250565038202c0000000000009d012a1f001f0000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(webp_vp8) >= 64, 'WebP VP8 fixture must be at least 64 bytes, got ' || octet_length(webp_vp8);
  ASSERT public.is_collection_image('image/webp', webp_vp8) = true,
    'Valid 32x32 WebP VP8 should return true';
  RAISE NOTICE 'PASS: Valid WebP VP8 (32x32)';
END $$;

-- Test 4: Valid WebP VP8L (32x32) — lossless
-- VP8L: signature 0x2F at 0-based 20 (1-based 21)
--       packed dimensions at 0-based 21-24 (1-based 22-25)
--       packed = (width-1) | ((height-1) << 14) = 31 | (31 << 14) = 507935 = 0x0007C01F
DO $$
DECLARE
  webp_vp8l bytea := decode(
    '52494646' ||            -- RIFF
    '38000000' ||            -- size = 56
    '57454250' ||            -- WEBP
    '5650384c' ||            -- "VP8L" chunk type
    '2c000000' ||            -- chunk size = 44
    '2f' ||                  -- signature byte (0x2F)
    '1fc00700' ||            -- packed dimensions (little-endian): 0x0007C01F
    '000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(webp_vp8l) >= 64, 'WebP VP8L fixture must be at least 64 bytes, got ' || octet_length(webp_vp8l);
  ASSERT public.is_collection_image('image/webp', webp_vp8l) = true,
    'Valid 32x32 WebP VP8L should return true';
  RAISE NOTICE 'PASS: Valid WebP VP8L (32x32)';
END $$;

-- Test 5: Valid WebP VP8X (32x32) — extended
-- VP8X: canvas width-1 at 0-based 24-26 (1-based 25-27)
--       canvas height-1 at 0-based 27-29 (1-based 28-30)
DO $$
DECLARE
  webp_vp8x bytea := decode(
    '52494646' ||            -- RIFF
    '38000000' ||            -- size = 56
    '57454250' ||            -- WEBP
    '56503858' ||            -- "VP8X" chunk type
    '2c000000' ||            -- chunk size = 44
    '00' ||                  -- flags
    '000000' ||              -- reserved
    '1f0000' ||              -- canvas width-1 = 31 (24-bit, little-endian) -> 32
    '1f0000' ||              -- canvas height-1 = 31 (24-bit, little-endian) -> 32
    '00000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(webp_vp8x) >= 64, 'WebP VP8X fixture must be at least 64 bytes, got ' || octet_length(webp_vp8x);
  ASSERT public.is_collection_image('image/webp', webp_vp8x) = true,
    'Valid 32x32 WebP VP8X should return true';
  RAISE NOTICE 'PASS: Valid WebP VP8X (32x32)';
END $$;

-- ============================================================
-- NEGATIVE TESTS
-- ============================================================

-- Test 6: Invalid PNG (wrong magic bytes)
DO $$
DECLARE
  bad_png bytea := decode(
    '0000000000000000' ||
    '0000000d49484452' ||
    '00000020000000200802000000' ||
    '00000000' ||
    '0000000000000000000000000000000000000000000000000000000000000000' ||
    '0000000049454e44ae426082',
    'hex');
BEGIN
  ASSERT octet_length(bad_png) >= 64, 'Bad PNG fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/png', bad_png) = false,
    'Invalid PNG (wrong magic) should return false';
  RAISE NOTICE 'PASS: Invalid PNG (wrong magic bytes)';
END $$;

-- Test 7: Invalid PNG (wrong IEND trailer)
DO $$
DECLARE
  bad_png bytea := decode(
    '89504e470d0a1a0a' ||
    '0000000d49484452' ||
    '00000020000000200802000000' ||
    '00000000' ||
    '0000000000000000000000000000000000000000000000000000000000000000' ||
    '000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_png) >= 64, 'Bad PNG fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/png', bad_png) = false,
    'Invalid PNG (wrong IEND) should return false';
  RAISE NOTICE 'PASS: Invalid PNG (wrong IEND trailer)';
END $$;

-- Test 8: Invalid PNG (dimensions too small: 1x1)
DO $$
DECLARE
  tiny_png bytea := decode(
    '89504e470d0a1a0a' ||
    '0000000d49484452' ||
    '00000001000000010802000000' ||
    '00000000' ||
    '0000000000000000000000000000000000000000000000000000000000000000' ||
    '0000000049454e44ae426082',
    'hex');
BEGIN
  ASSERT octet_length(tiny_png) >= 64, 'Tiny PNG fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/png', tiny_png) = false,
    'Invalid PNG (1x1 dimensions) should return false';
  RAISE NOTICE 'PASS: Invalid PNG (dimensions too small)';
END $$;

-- Test 9: Invalid JPEG (wrong magic bytes)
DO $$
DECLARE
  bad_jpeg bytea := decode(
    '000000' ||
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_jpeg) >= 64, 'Bad JPEG fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/jpeg', bad_jpeg) = false,
    'Invalid JPEG (wrong magic) should return false';
  RAISE NOTICE 'PASS: Invalid JPEG (wrong magic bytes)';
END $$;

-- Test 10: Invalid JPEG (missing EOI marker)
DO $$
DECLARE
  no_eoi_jpeg bytea := decode(
    'ffd8ffe0' ||
    '00104a46494600010100000100010000' ||
    'ffdb004300' ||
    '030202020202030202020303030304060404040404080606050609080a0a090809090a0c0f0c0a0b0e0b09090d110d0e0f101011100a0c12131210130f101010' ||
    'ffc0000b080020002001011100' ||
    'ffc40014000100000000000000000000000000000000' ||
    'ffda0008010100003f00' ||
    '00' ||
    '000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(no_eoi_jpeg) >= 64, 'No-EOI JPEG fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/jpeg', no_eoi_jpeg) = false,
    'Invalid JPEG (missing EOI) should return false';
  RAISE NOTICE 'PASS: Invalid JPEG (missing EOI marker)';
END $$;

-- Test 11: Invalid WebP (wrong RIFF signature)
DO $$
DECLARE
  bad_riff bytea := decode(
    '00000000' ||
    '26000000' ||
    '57454250' ||
    '56503820' ||
    '16000000' ||
    '000000' ||
    '9d012a' ||
    '1f00' ||
    '1f00' ||
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_riff) >= 64, 'Bad RIFF fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', bad_riff) = false,
    'Invalid WebP (wrong RIFF) should return false';
  RAISE NOTICE 'PASS: Invalid WebP (wrong RIFF signature)';
END $$;

-- Test 12: Invalid WebP (wrong WEBP signature)
DO $$
DECLARE
  bad_webp_sig bytea := decode(
    '52494646' ||
    '26000000' ||
    '00000000' ||
    '56503820' ||
    '16000000' ||
    '000000' ||
    '9d012a' ||
    '1f00' ||
    '1f00' ||
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_webp_sig) >= 64, 'Bad WEBP sig fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', bad_webp_sig) = false,
    'Invalid WebP (wrong WEBP signature) should return false';
  RAISE NOTICE 'PASS: Invalid WebP (wrong WEBP signature)';
END $$;

-- Test 13: Invalid WebP (malformed RIFF size - too large)
DO $$
DECLARE
  bad_riff_size bytea := decode(
    '52494646' ||
    'ff000000' ||            -- wrong size (255 instead of actual)
    '57454250' ||
    '56503820' ||
    '16000000' ||
    '000000' ||
    '9d012a' ||
    '1f00' ||
    '1f00' ||
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_riff_size) >= 64, 'Bad RIFF size fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', bad_riff_size) = false,
    'Invalid WebP (malformed RIFF size) should return false';
  RAISE NOTICE 'PASS: Invalid WebP (malformed RIFF size)';
END $$;

-- Test 14: Invalid WebP (unsupported chunk type)
DO $$
DECLARE
  bad_chunk bytea := decode(
    '52494646' ||
    '26000000' ||
    '57454250' ||
    '41424344' ||            -- wrong chunk type "ABCD"
    '16000000' ||
    '000000' ||
    '9d012a' ||
    '1f00' ||
    '1f00' ||
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_chunk) >= 64, 'Bad chunk fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', bad_chunk) = false,
    'Invalid WebP (unsupported chunk) should return false';
  RAISE NOTICE 'PASS: Invalid WebP (unsupported chunk type)';
END $$;

-- Test 15: Invalid WebP VP8 (wrong start code)
DO $$
DECLARE
  bad_vp8 bytea := decode(
    '52494646' ||
    '26000000' ||
    '57454250' ||
    '56503820' ||
    '16000000' ||
    '000000' ||              -- wrong start code
    '9d012a' ||              -- (this is at wrong offset now, but start code at 23-25 should be 9d 01 2a)
    '1f00' ||
    '1f00' ||
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_vp8) >= 64, 'Bad VP8 fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', bad_vp8) = false,
    'Invalid WebP VP8 (wrong start code) should return false';
  RAISE NOTICE 'PASS: Invalid WebP VP8 (wrong start code)';
END $$;

-- Test 16: Invalid WebP VP8 (dimensions too large)
DO $$
DECLARE
  big_vp8 bytea := decode(
    '52494646' ||
    '26000000' ||
    '57454250' ||
    '56503820' ||
    '16000000' ||
    '000000' ||
    '9d012a' ||
    'ffff' ||                -- width = 65535 (masked to 16383, > 10000)
    'ffff' ||                -- height = 65535 (masked to 16383, > 10000)
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(big_vp8) >= 64, 'Big VP8 fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', big_vp8) = false,
    'Invalid WebP VP8 (dimensions too large) should return false';
  RAISE NOTICE 'PASS: Invalid WebP VP8 (dimensions too large)';
END $$;

-- Test 17: Invalid WebP VP8L (wrong signature byte)
DO $$
DECLARE
  bad_vp8l bytea := decode(
    '52494646' ||
    '26000000' ||
    '57454250' ||
    '5650384c' ||
    '16000000' ||
    '00' ||                  -- wrong signature (should be 0x2f)
    '1fc00700' ||
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_vp8l) >= 64, 'Bad VP8L fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', bad_vp8l) = false,
    'Invalid WebP VP8L (wrong signature) should return false';
  RAISE NOTICE 'PASS: Invalid WebP VP8L (wrong signature byte)';
END $$;

-- Test 18: Invalid WebP VP8X (dimensions too small)
DO $$
DECLARE
  tiny_vp8x bytea := decode(
    '52494646' ||
    '1e000000' ||
    '57454250' ||
    '56503858' ||
    '0a000000' ||
    '00' ||
    '000000' ||
    '000000' ||              -- width-1 = 0 -> width = 1 (too small)
    '000000' ||              -- height-1 = 0 -> height = 1 (too small)
    '0000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT public.is_collection_image('image/webp', tiny_vp8x) = false,
    'Invalid WebP VP8X (dimensions too small) should return false';
  RAISE NOTICE 'PASS: Invalid WebP VP8X (dimensions too small)';
END $$;

-- Test 19: Truncated file (below 64 bytes)
DO $$
DECLARE
  tiny bytea := decode('89504e470d0a1a0a', 'hex');
BEGIN
  ASSERT public.is_collection_image('image/png', tiny) = false,
    'Truncated file (below 64 bytes) should return false';
  RAISE NOTICE 'PASS: Truncated file (below 64 bytes)';
END $$;

-- Test 20: Wrong MIME type (GIF)
DO $$
DECLARE
  gif bytea := decode(
    '4749463839610100010000ff002c00000000010001000002024401003b' ||
    '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(gif) >= 64, 'GIF fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/gif', gif) = false,
    'Wrong MIME type (GIF) should return false';
  RAISE NOTICE 'PASS: Wrong MIME type (GIF)';
END $$;

-- Test 21: NULL content returns NULL (STRICT function)
DO $$
BEGIN
  ASSERT public.is_collection_image('image/png', NULL) IS NULL,
    'NULL content should return NULL (STRICT)';
  RAISE NOTICE 'PASS: NULL content returns NULL';
END $$;

-- Test 22: NULL mime returns NULL (STRICT function)
DO $$
BEGIN
  ASSERT public.is_collection_image(NULL, decode('89504e470d0a1a0a0000000d494844520000002000000020080200000000000000000000000000000000000000000000000000000000000049454e44ae426082', 'hex')) IS NULL,
    'NULL mime should return NULL (STRICT)';
  RAISE NOTICE 'PASS: NULL mime returns NULL';
END $$;

-- Test 23: Malformed chunk length (chunk size field says 0 but file has data)
DO $$
DECLARE
  bad_chunk_size bytea := decode(
    '52494646' ||
    '26000000' ||
    '57454250' ||
    '56503820' ||
    '00000000' ||            -- chunk size = 0 (malformed)
    '000000' ||
    '9d012a' ||
    '1f00' ||
    '1f00' ||
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(bad_chunk_size) >= 64, 'Bad chunk size fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', bad_chunk_size) = false,
    'Invalid WebP (malformed chunk length) should return false';
  RAISE NOTICE 'PASS: Invalid WebP (malformed chunk length)';
END $$;

-- Test 24: Truncated VP8 payload (file ends before width/height)
DO $$
DECLARE
  truncated bytea := decode(
    '52494646' ||
    '14000000' ||            -- size = 20
    '57454250' ||
    '56503820' ||
    '0a000000' ||            -- chunk size = 10
    '000000' ||              -- frame tag
    '9d012a' ||              -- start code
    '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    'hex');
BEGIN
  ASSERT octet_length(truncated) >= 64, 'Truncated fixture must be at least 64 bytes';
  ASSERT public.is_collection_image('image/webp', truncated) = false,
    'Truncated WebP (missing width/height) should return false';
  RAISE NOTICE 'PASS: Truncated WebP payload';
END $$;

DO $$
BEGIN
  RAISE NOTICE '=== All is_collection_image tests passed ===';
END $$;
