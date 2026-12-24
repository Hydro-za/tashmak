-- Files are not kept in the system any more: nobody can upload or register one, from the app or outside it.
drop policy if exists "job files upload" on storage.objects;
revoke execute on function public.register_file from public, anon, authenticated;
revoke execute on function public.set_final_file from public, anon, authenticated;
