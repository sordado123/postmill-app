-- Older workers may have attempted a final write before the delivery ledger
-- existed. Never let deployment replay those ambiguous writes automatically.
-- Deploy order (audit L2): stop publishing workers first, run this
-- migration, then deploy the new code. Rows attempted by old workers after
-- this guard runs (rolling deploy / queue backlog) are NOT covered, and
-- PUBLISHING rows with publishAttemptedAt IS NULL are assumed never
-- attempted. The original error is appended to, never discarded.
UPDATE "Post" SET state='ERROR', "publishOutcome"='unknown',
  error='Resultado da publicação anterior à atualização não confirmado. Confira o canal antes de reenviar.'
    || CASE WHEN error IS NOT NULL AND error <> '' THEN ' | Erro original: ' || error ELSE '' END
WHERE "creationMethod" <> 'IMPORT' AND state='PUBLISHING' AND "publishAttemptedAt" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "PublicationDelivery" d WHERE d."postId"="Post".id);
UPDATE "Post" SET "publishOutcome"='unknown'
WHERE "creationMethod" <> 'IMPORT' AND state='ERROR' AND "publishOutcome" IS NULL
  AND error LIKE 'Publish outcome unknown:%';
