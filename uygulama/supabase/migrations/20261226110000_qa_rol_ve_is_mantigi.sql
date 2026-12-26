-- =====================================================================
-- QA Raporu (H-07, H-08, H-09, H-10, H-11):
-- Yetkilendirme, rol modeli, oturum askısı ve iş mantığı kuralları
-- =====================================================================

-- H-07: Yönetici hesapları hiçbir yoldan (Kullanıcılar veya Şikâyetler) askıya alınamaz
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    if not public.is_admin() then
      new.role := old.role;
      new.mentor_status := old.mentor_status;
      new.is_suspended := old.is_suspended;
    elsif old.role = 'admin' and new.is_suspended is distinct from old.is_suspended and new.is_suspended then
      raise exception 'Yönetici hesapları askıya alınamaz.';
    end if;
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  return new;
end;
$$;

-- H-08: Askıya alınan kullanıcının oturumu anında düşebilsin diye profiles tablosunu Realtime'a ekle
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.profiles;
    exception when duplicate_object then
      null;
    end;
  end if;
end;
$$;

-- H-09: Proje oluşturma yalnızca öğrenciler (ve öğrenci numaralı yöneticiler) içindir; mentörler proje açamaz
create or replace function public.can_create_project()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_active_user() and public.can_apply_as_student((select auth.uid()));
$$;

revoke execute on function public.can_create_project() from public, anon;
grant execute on function public.can_create_project() to authenticated;

drop policy if exists "Aktif kullanıcı proje oluşturur" on public.projects;
drop policy if exists "Aktif öğrenci proje oluşturur" on public.projects;
create policy "Aktif öğrenci proje oluşturur" on public.projects
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and public.can_create_project()
  );

-- H-10: Görüşme başlangıç tarihi sunucu/veritabanı katmanında da geçmişte olamaz
create or replace function public.check_meeting_future()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at)
     and new.starts_at < now() then
    raise exception 'Geçmiş bir tarihe görüşme planlanamaz.';
  end if;
  return new;
end;
$$;

drop trigger if exists meetings_check_future on public.meetings;
create trigger meetings_check_future
  before insert or update of starts_at on public.meetings
  for each row execute function public.check_meeting_future();

-- H-11: Proje durumu geçiş kuralı (tamamlanmış veya iptal edilmiş proje yeniden açılamaz)
create or replace function public.protect_project_columns()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.owner_id := old.owner_id;
  new.created_at := old.created_at;
  new.updated_at := now();

  if new.status is distinct from old.status
     and (select auth.uid()) is not null
     and old.status in ('completed', 'cancelled') then
    raise exception 'Tamamlanmış veya iptal edilmiş bir projenin durumu değiştirilemez.';
  end if;

  if new.mentor_id is distinct from old.mentor_id
     and (select auth.uid()) is not null
     and not public.is_admin()
     and coalesce(current_setting('app.mentor_assignment', true), '') <> 'on'
     and new.mentor_id is not null then
    raise exception 'Mentör yalnızca mentörlük talebi kabul edilerek atanabilir.';
  end if;

  if new.team_size < public.project_member_count(new.id) then
    raise exception 'Takım büyüklüğü mevcut üye sayısından küçük olamaz.';
  end if;
  return new;
end;
$$;
