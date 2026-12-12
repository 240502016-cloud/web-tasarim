-- Öğrenci numaralı KOSTÜ e-postası olan yöneticiler (ör. platformu yöneten öğrenci) de
-- projelere başvurabilir ve davet edilebilir. Personel e-postalı yöneticiler başvuramaz.

create function public.can_apply_as_student(p_profile uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = p_profile
      and (
        p.role = 'student'
        or (p.role = 'admin' and public.kostu_ogrenci_no(u.email) is not null)
      )
  );
$$;

revoke execute on function public.can_apply_as_student(uuid) from public, anon, authenticated;

create or replace function public.check_new_application()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_project public.projects;
begin
  if not public.can_apply_as_student(new.student_id) then
    raise exception 'Projelere yalnızca öğrenciler başvurabilir.';
  end if;

  select * into v_project from public.projects where id = new.project_id;
  if v_project.status <> 'open' then
    raise exception 'Bu proje başvuruya açık değil.';
  end if;
  if public.project_member_count(new.project_id) >= v_project.team_size then
    raise exception 'Takım dolu, bu projeye başvuru alınmıyor.';
  end if;
  if exists (
    select 1 from public.project_members
    where project_id = new.project_id and profile_id = new.student_id
  ) then
    raise exception 'Zaten bu projenin takımındasın.';
  end if;
  if exists (
    select 1 from public.applications
    where project_id = new.project_id and student_id = new.student_id and status = 'pending'
  ) then
    raise exception 'Bu projeye zaten başvurdun.';
  end if;

  new.status := 'pending';
  new.created_at := now();
  new.decided_at := null;
  return new;
end;
$$;

create or replace function public.invite_to_project(p_project uuid, p_student uuid)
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
  if v_ogrenci.id is null or v_ogrenci.is_suspended or not public.can_apply_as_student(p_student) then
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
