-- =====================================================================
-- H-01–H-24 düzeltmelerinin incelemesinde bulunan eksikler
-- =====================================================================

-- H-03 devamı: Güvenlik sorusu kayıtta user_metadata ile gelir ve handle_new_user cevabın
-- yalnızca özetini saklar. Ancak düz metin cevap auth.users.raw_user_meta_data içinde (ve
-- oradan üretilen oturum anahtarında) kalıyordu. Kayıttan hemen sonra ikisi de silinir.
create function public.guvenlik_cevabini_metadatadan_sil()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update auth.users
    set raw_user_meta_data = raw_user_meta_data - 'security_question' - 'security_answer'
    where id = new.id;
  return null;
end;
$$;

revoke execute on function public.guvenlik_cevabini_metadatadan_sil() from public, anon, authenticated;

create trigger on_auth_user_created_cevap_sil
  after insert on auth.users
  for each row
  when (new.raw_user_meta_data ?| array['security_question', 'security_answer'])
  execute function public.guvenlik_cevabini_metadatadan_sil();

update auth.users
  set raw_user_meta_data = raw_user_meta_data - 'security_question' - 'security_answer'
  where raw_user_meta_data ?| array['security_question', 'security_answer'];

-- H-18 devamı: Görüşme planlamak gibi düzenlemek de aktif (askıda olmayan) hesap ister
drop policy if exists "Görüşmeyi oluşturan ya da lider günceller" on public.meetings;
create policy "Görüşmeyi oluşturan ya da lider günceller" on public.meetings
  for update to authenticated
  using (
    (created_by = (select auth.uid()) or public.is_project_owner(project_id))
    and public.is_active_user()
  )
  with check (
    (created_by = (select auth.uid()) or public.is_project_owner(project_id))
    and public.is_active_user()
  );
