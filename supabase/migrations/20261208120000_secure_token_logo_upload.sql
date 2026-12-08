-- Public buckets serve known object URLs without granting permission to enumerate storage.objects.
-- Uploads and modifications must go through the signed server endpoint.
DROP POLICY IF EXISTS "logos_public_upload" ON storage.objects;
DROP POLICY IF EXISTS logos_public_upload ON storage.objects;
DROP POLICY IF EXISTS "logos_public_update" ON storage.objects;
DROP POLICY IF EXISTS logos_public_read ON storage.objects;
DROP POLICY IF EXISTS "Public can view token logos" ON storage.objects;
