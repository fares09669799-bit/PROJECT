-- ============================================================================
-- Migration 0001: Extensions, Private Schema, UUIDv7 Generator & Trigger Helpers
-- BakeManager V2.0 — PostgreSQL 17 / Supabase
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- RFC 9562 time-ordered UUIDv7 generator (PostgreSQL 17 compatible)
-- Ensures B-Tree index locality and parity with client-side UUIDv7 generation.
CREATE OR REPLACE FUNCTION private.generate_uuid_v7()
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  unix_ts_ms bigint;
  uuid_bytes bytea;
BEGIN
  unix_ts_ms := floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  uuid_bytes := extensions.gen_random_bytes(16);

  -- 48-bit big-endian Unix timestamp in milliseconds
  uuid_bytes := set_byte(uuid_bytes, 0, ((unix_ts_ms >> 40) & 255)::int);
  uuid_bytes := set_byte(uuid_bytes, 1, ((unix_ts_ms >> 32) & 255)::int);
  uuid_bytes := set_byte(uuid_bytes, 2, ((unix_ts_ms >> 24) & 255)::int);
  uuid_bytes := set_byte(uuid_bytes, 3, ((unix_ts_ms >> 16) & 255)::int);
  uuid_bytes := set_byte(uuid_bytes, 4, ((unix_ts_ms >> 8) & 255)::int);
  uuid_bytes := set_byte(uuid_bytes, 5, (unix_ts_ms & 255)::int);

  -- Version 7 (0111xxxx)
  uuid_bytes := set_byte(uuid_bytes, 6, (get_byte(uuid_bytes, 6) & 15) | 112);
  -- Variant RFC 4122/9562 (10xxxxxx)
  uuid_bytes := set_byte(uuid_bytes, 8, (get_byte(uuid_bytes, 8) & 63) | 128);

  RETURN encode(uuid_bytes, 'hex')::uuid;
END;
$$;

REVOKE ALL ON FUNCTION private.generate_uuid_v7() FROM PUBLIC, anon, authenticated;

-- Standard updated_at trigger helper
CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.set_updated_at() FROM PUBLIC, anon, authenticated;
