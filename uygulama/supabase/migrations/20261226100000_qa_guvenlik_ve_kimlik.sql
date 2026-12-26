-- =====================================================================
-- QA Raporu (H-01, H-02, H-03, H-05, H-06):
-- Kimlik doğrulama, güvenlik sorusu ve hesap silme sıkılaştırmaları
-- =====================================================================

-- H-02: Tekrarlayan yanlış denemelerde kilit sayacı ve kalıcı kilit takibi
alter table public.guvenlik_sorulari
  add column if not exists kilit_sayisi smallint not null default 0,
  add column if not exists kalici_kilit boolean not null default false;

-- H-01: Ziyaretçinin e-posta girerek hesabın varlığını ve güvenlik sorusunu öğrenmesini engelle
revoke execute on function public.guvenlik_sorusu_getir(text) from public, anon, authenticated;

-- Giriş yapmış kullanıcı sorusunu güncellediğinde kilit sayaçlarını da sıfırla
create or replace function public.guvenlik_sorusu_ayarla(p_soru text, p_cevap text, p_sifre text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := (select auth.uid());
  v_ozet text;
  v_cevap text := public.guvenlik_cevabi_duzenle(p_cevap);
begin
  if v_id is null then
    raise exception 'Bu işlem için giriş yapmalısınız.';
  end if;

  select encrypted_password into v_ozet from auth.users where id = v_id;
  if v_ozet is null or v_ozet <> extensions.crypt(coalesce(p_sifre, ''), v_ozet) then
    raise exception 'Mevcut şifren hatalı.';
  end if;

  if char_length(trim(coalesce(p_soru, ''))) not between 5 and 150 then
    raise exception 'Bir güvenlik sorusu seç.';
  end if;
  if char_length(v_cevap) < 2 or char_length(v_cevap) > 100 then
    raise exception 'Cevap 2 ile 100 karakter arasında olmalı.';
  end if;

  insert into public.guvenlik_sorulari (user_id, soru, cevap_ozeti)
  values (v_id, trim(p_soru), extensions.crypt(v_cevap, extensions.gen_salt('bf', 10)))
  on conflict (user_id) do update
    set soru = excluded.soru,
        cevap_ozeti = excluded.cevap_ozeti,
        hatali_deneme = 0,
        kilit_sayisi = 0,
        kilit_bitis = null,
        kalici_kilit = false,
        guncellenme = now();
end;
$$;

-- H-01, H-02, H-05:
-- * Hesap varlığı ve güvenlik sorusu sızdırılmaz (nötr 'hatali' dönüşü).
-- * Yanlış deneme sayacı kilit sonrası sıfırlanmaz; 5/10/15 denemede artan kilit (15/60/360 dk),
--   20. yanlış denemede kalıcı kilit uygulanır.
-- * Güçlü şifre politikası: en az 8 karakter, büyük harf, küçük harf ve rakam.
drop function if exists public.sifreyi_soruyla_sifirla(text, text, text);

create function public.sifreyi_soruyla_sifirla(
  p_eposta text,
  p_cevap text,
  p_yeni_sifre text,
  p_soru text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kayit public.guvenlik_sorulari;
  v_deneme smallint;
  v_kilit_sayisi smallint;
  v_dakika integer;
  v_soru_eslesti boolean;
  v_cevap_eslesti boolean;
begin
  -- Şifre politikası kontrolü hesap aramasından önce yapılır (hesap varlığı sızmaz, hak yemez)
  if p_yeni_sifre is null or char_length(p_yeni_sifre) not between 8 and 72
     or p_yeni_sifre !~ '[a-zçğıöşü]'
     or p_yeni_sifre !~ '[A-ZÇĞİÖŞÜ]'
     or p_yeni_sifre !~ '[0-9]' then
    raise exception 'Yeni şifre en az 8 karakter olmalı; en az bir büyük harf, bir küçük harf ve bir rakam içermeli.';
  end if;

  select g.* into v_kayit
  from public.guvenlik_sorulari g
  join auth.users u on u.id = g.user_id
  where lower(u.email) = lower(trim(coalesce(p_eposta, '')))
  for update of g;

  -- Hesap veya güvenlik sorusu yoksa nötr yanıt dön (H-01: hesap numaralandırmayı engelle)
  if not found then
    return jsonb_build_object('durum', 'hatali');
  end if;

  if v_kayit.kalici_kilit then
    return jsonb_build_object('durum', 'kalici_kilit');
  end if;

  if v_kayit.kilit_bitis is not null and v_kayit.kilit_bitis > now() then
    return jsonb_build_object(
      'durum', 'kilitli',
      'dakika', ceil(extract(epoch from v_kayit.kilit_bitis - now()) / 60)::int
    );
  end if;

  v_soru_eslesti := p_soru is null or v_kayit.soru = trim(p_soru);
  v_cevap_eslesti := v_kayit.cevap_ozeti = extensions.crypt(public.guvenlik_cevabi_duzenle(p_cevap), v_kayit.cevap_ozeti);

  if not (v_soru_eslesti and v_cevap_eslesti) then
    v_deneme := v_kayit.hatali_deneme + 1;
    if v_deneme % 5 = 0 then
      v_kilit_sayisi := v_kayit.kilit_sayisi + 1;
      if v_kilit_sayisi >= 4 then
        update public.guvenlik_sorulari
          set hatali_deneme = v_deneme,
              kilit_sayisi = v_kilit_sayisi,
              kalici_kilit = true,
              kilit_bitis = null
          where user_id = v_kayit.user_id;
        return jsonb_build_object('durum', 'kalici_kilit');
      end if;
      v_dakika := case v_kilit_sayisi when 1 then 15 when 2 then 60 else 360 end;
      update public.guvenlik_sorulari
        set hatali_deneme = v_deneme,
            kilit_sayisi = v_kilit_sayisi,
            kilit_bitis = now() + make_interval(mins => v_dakika)
        where user_id = v_kayit.user_id;
      return jsonb_build_object('durum', 'kilitli', 'dakika', v_dakika);
    end if;

    update public.guvenlik_sorulari
      set hatali_deneme = v_deneme
      where user_id = v_kayit.user_id;
    return jsonb_build_object('durum', 'hatali');
  end if;

  update auth.users
    set encrypted_password = extensions.crypt(p_yeni_sifre, extensions.gen_salt('bf', 10)),
        updated_at = now()
    where id = v_kayit.user_id;
  update public.guvenlik_sorulari
    set hatali_deneme = 0,
        kilit_sayisi = 0,
        kilit_bitis = null,
        kalici_kilit = false
    where user_id = v_kayit.user_id;

  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = $1' using v_kayit.user_id;
  end if;
  if to_regclass('auth.refresh_tokens') is not null then
    execute 'delete from auth.refresh_tokens where user_id = $1' using v_kayit.user_id::text;
  end if;

  return jsonb_build_object('durum', 'tamam');
end;
$$;

revoke execute on function public.sifreyi_soruyla_sifirla(text, text, text, text) from public;
grant execute on function public.sifreyi_soruyla_sifirla(text, text, text, text) to anon, authenticated;

-- H-03: Kayıt sırasında güvenlik sorusu ve cevabı aynı işlemde (atomik) kaydedilir.
-- Böylece ağ hatası veya e-posta doğrulama beklemesi yüzünden güvenlik sorusuz hesap oluşmaz.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role public.user_role := case when v_meta ->> 'role' = 'mentor' then 'mentor' else 'student' end;
  v_soru text := trim(coalesce(v_meta ->> 'security_question', ''));
  v_cevap text := public.guvenlik_cevabi_duzenle(v_meta ->> 'security_answer');
begin
  perform public.kostu_eposta_dogrula(
    new.email,
    v_role,
    case when v_role = 'student' then nullif(v_meta ->> 'class_year', '')::smallint end
  );

  insert into public.profiles (
    id, full_name, role, department, class_year,
    title, expertise, experience_years, mentor_capacity, mentor_status
  ) values (
    new.id,
    left(coalesce(nullif(trim(v_meta ->> 'full_name'), ''), 'Kullanıcı'), 80),
    v_role,
    case when v_role = 'student' then nullif(v_meta ->> 'department', '') end,
    case when v_role = 'student' then nullif(v_meta ->> 'class_year', '')::smallint end,
    case when v_role = 'mentor' then nullif(v_meta ->> 'title', '') end,
    case when v_role = 'mentor' then nullif(v_meta ->> 'expertise', '') end,
    case when v_role = 'mentor' then nullif(v_meta ->> 'experience_years', '')::smallint end,
    coalesce(nullif(v_meta ->> 'mentor_capacity', '')::smallint, 2),
    case when v_role = 'mentor' then 'pending'::public.mentor_status end
  );

  if (v_meta ? 'security_question') or (v_meta ? 'security_answer') then
    if char_length(v_soru) not between 5 and 150 then
      raise exception 'Bir güvenlik sorusu seç.';
    end if;
    if char_length(v_cevap) < 2 or char_length(v_cevap) > 100 then
      raise exception 'Cevap 2 ile 100 karakter arasında olmalı.';
    end if;
    insert into public.guvenlik_sorulari (user_id, soru, cevap_ozeti)
    values (new.id, v_soru, extensions.crypt(v_cevap, extensions.gen_salt('bf', 10)));
  end if;

  return new;
end;
$$;

-- H-06: Hesabı silmeden önce mevcut şifreyi doğrula
drop function if exists public.delete_my_account();

create function public.delete_my_account(p_sifre text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := (select auth.uid());
  v_ozet text;
begin
  if v_id is null then
    raise exception 'Bu işlem için giriş yapmalısınız.';
  end if;

  select encrypted_password into v_ozet from auth.users where id = v_id;
  if v_ozet is null or v_ozet <> extensions.crypt(coalesce(p_sifre, ''), v_ozet) then
    raise exception 'Mevcut şifren hatalı.';
  end if;

  delete from auth.users where id = v_id;
end;
$$;

revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
