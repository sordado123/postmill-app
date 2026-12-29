-- The concurrent replacement must be valid before relaxing the old constraint.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_index WHERE indexrelid = '"Post_organizationId_productionKey_key"'::regclass AND indisvalid AND indisunique) THEN
    RAISE EXCEPTION 'Missing valid org-scoped production key';
  END IF;
END $$;
DROP INDEX IF EXISTS "Post_productionKey_key";
