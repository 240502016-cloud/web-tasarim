-- Proje lideri, projesine uygun öğrencileri başvurmaya davet edebilir.
-- Davet bir bildirim olarak gider; öğrenci yine normal başvuru akışıyla katılır
-- (lider kabul edince takıma girer). Aynı öğrenci aynı projeye bir kez davet edilir.

create table public.project_invites (
  project_id uuid not null references public.projects (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (project_id, student_id)
);

create index on public.project_invites (student_id);

alter table public.project_invites enable row level security;
revoke all on public.project_invites from public, anon, authenticated;
grant select on public.project_invites to authenticated;

-- Davet edilen öğrenci ve proje lideri görür; ekleme yalnız aşağıdaki fonksiyonla
create policy "Davetleri lider ve davet edilen görür" on public.project_invites
  for select to authenticated
  using (student_id = (select auth.uid()) or public.is_project_owner(project_id) or public.is_admin());

create function public.invite_to_project(p_project uuid, p_student uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_proje public.projects;
  v_ogrenci public.profiles;
  v_lider text;
begin
  if not public.is_active_user() then
    raise exception 'Bu işlem için giriş yapmalısınız.';
  end if;
  if not public.is_project_owner(p_project) then
    raise exception 'Öğrencileri yalnızca proje lideri davet edebilir.';
  end if;

  select * into v_proje from public.projects where id = p_project;
  if v_proje.status <> 'open' then
    raise exception 'Yalnızca başvuruya açık projelere davet gönderilebilir.';
  end if;
  if public.project_member_count(p_project) >= v_proje.team_size then
    raise exception 'Takım dolu; yeni davet gönderilemez.';
  end if;

  select * into v_ogrenci from public.profiles where id = p_student;
  if v_ogrenci.id is null or v_ogrenci.role <> 'student' or v_ogrenci.is_suspended then
    raise exception 'Yalnızca öğrenciler davet edilebilir.';
  end if;
  if exists (
    select 1 from public.project_members where project_id = p_project and profile_id = p_student
  ) then
    raise exception 'Bu öğrenci zaten takımda.';
  end if;
  if exists (
    select 1 from public.applications
    where project_id = p_project and student_id = p_student and status = 'pending'
  ) then
    raise exception 'Bu öğrencinin bekleyen bir başvurusu var; Başvurular bölümünden değerlendirebilirsin.';
  end if;

  insert into public.project_invites (project_id, student_id, invited_by)
  values (p_project, p_student, (select auth.uid()))
  on conflict do nothing;
  if not found then
    raise exception 'Bu öğrenciyi bu projeye zaten davet ettin.';
  end if;

  select full_name into v_lider from public.profiles where id = (select auth.uid());
  perform public.notify(
    p_student,
    'project_invite',
    jsonb_build_object('project_id', p_project, 'project_title', v_proje.title, 'name', v_lider)
  );
end;
$$;

revoke execute on function public.invite_to_project(uuid, uuid) from public, anon;
grant execute on function public.invite_to_project(uuid, uuid) to authenticated;
