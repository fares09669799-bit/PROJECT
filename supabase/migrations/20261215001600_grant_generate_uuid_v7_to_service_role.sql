-- ============================================================================
-- Migration 0016: Allow service_role (Edge Functions) to evaluate DEFAULT private.generate_uuid_v7()
-- Fixes HTTP 500 "permission denied for function generate_uuid_v7" in admin-create-user
-- BakeManager V2.0
-- ============================================================================

GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.generate_uuid_v7() TO service_role;
