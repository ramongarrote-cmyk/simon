-- Ultima APK de la app para descargarla desde el aviso de "version nueva".
-- Bucket privado "apk" con un solo fichero: simon-vNN.apk (al subir una nueva se borra la anterior).
-- La app lista el bucket, saca el numero del nombre y, si es mayor que el suyo, avisa y descarga con URL firmada.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('apk', 'apk', false, 52428800, array['application/vnd.android.package-archive', 'application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "apk: leer usuarios" on storage.objects;
create policy "apk: leer usuarios" on storage.objects
  for select to authenticated using (bucket_id = 'apk');
