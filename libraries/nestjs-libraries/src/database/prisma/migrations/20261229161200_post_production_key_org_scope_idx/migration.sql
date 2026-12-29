-- The scoped index was built concurrently before the drop, never after it.
-- Assert that the replacement covers the ordered conflict target.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indrelid = '"Post"'::regclass
      AND i.indexrelid = '"Post_organizationId_productionKey_key"'::regclass
      AND i.indisvalid AND i.indisunique AND i.indpred IS NULL AND i.indnkeyatts = 2
      AND pg_get_indexdef(i.indexrelid, 1, true) = '"organizationId"'
      AND pg_get_indexdef(i.indexrelid, 2, true) = '"productionKey"'
  ) THEN
    RAISE EXCEPTION 'Unexpected production key definition';
  END IF;
END $$;
