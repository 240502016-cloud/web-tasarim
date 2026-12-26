-- =====================================================================
-- QA Raporu (H-18):
-- Planlanmış görüşmelerin düzenlenebilmesi (UPDATE RLS + bildirim)
-- =====================================================================

drop policy if exists "Görüşmeyi oluşturan ya da lider günceller" on public.meetings;
create policy "Görüşmeyi oluşturan ya da lider günceller" on public.meetings
  for update to authenticated
  using (created_by = (select auth.uid()) or public.is_project_owner(project_id))
  with check (created_by = (select auth.uid()) or public.is_project_owner(project_id));

grant update (starts_at, duration_min, meeting_url, note) on public.meetings to authenticated;

-- Görüşme güncellendiğinde ekibe tek bildirim gider (sil + yeniden oluştur çift bildirimi yerine)
create or replace function public.notify_on_meeting()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_project public.projects;
  v_kisi uuid;
  v_tur text := case when tg_op = 'UPDATE' then 'meeting_updated' else 'meeting_planned' end;
  v_yapan uuid := coalesce((select auth.uid()), new.created_by);
begin
  if tg_op = 'UPDATE'
     and new.starts_at is not distinct from old.starts_at
     and new.duration_min is not distinct from old.duration_min
     and new.meeting_url is not distinct from old.meeting_url
     and new.note is not distinct from old.note then
    return new;
  end if;

  select * into v_project from public.projects where id = new.project_id;
  for v_kisi in
    select profile_id from public.project_members where project_id = new.project_id
    union
    select v_project.mentor_id where v_project.mentor_id is not null
  loop
    if v_kisi <> v_yapan then
      perform public.notify(v_kisi, v_tur,
        jsonb_build_object('project_id', v_project.id, 'project_title', v_project.title,
                           'starts_at', new.starts_at));
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists meetings_notify on public.meetings;
create trigger meetings_notify
  after insert or update on public.meetings
  for each row execute function public.notify_on_meeting();
