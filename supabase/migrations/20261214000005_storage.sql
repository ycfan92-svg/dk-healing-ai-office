-- =====================================================================
-- DK Healing AI Office — 0005 Storage buckets
-- All buckets are PRIVATE. There are intentionally no storage policies
-- for end users: the server verifies permissions against the database
-- (RLS) and then issues short-lived signed upload / download URLs.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('attachments', 'attachments', false, 26214400,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf', 'text/csv',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'application/xml', 'text/xml']),
  ('exports', 'exports', false, 524288000, null),
  ('company', 'company', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;
