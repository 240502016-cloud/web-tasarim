-- Şifremi unuttum: e-posta gönderimi (SMTP) olmadan güvenlik sorusuyla şifre sıfırlama.
-- Cevaplar düz metin olarak değil, bcrypt özeti olarak saklanır; tabloya API'den hiç erişilemez.
-- 5 yanlış cevaptan sonra hesap 15 dakika kilitlenir.

create extension if not exists pgcrypto with schema extensions;

create table public.guvenlik_sorulari (
  user_id uuid primary key references auth.users (id) on delete cascade,
  soru text not null check (char_length(soru) between 5 and 150),
  cevap_ozeti text not null,
  hatali_deneme smallint not null default 0,
  kilit_bitis timestamptz,
  guncellenme timestamptz not null default now()
);

-- Politika yok: yalnız aşağıdaki SECURITY DEFINER fonksiyonlar okuyup yazabilir
alter table public.guvenlik_sorulari enable row level security;
revoke all on public.guvenlik_sorulari from public, anon, authenticated;

-- "  İstanbul " ile "istanbul" aynı cevap sayılsın (Türkçe harfler sadeleştirilir)
create function public.guvenlik_cevabi_duzenle(p_cevap text)
returns text
language sql immutable
set search_path = ''
as $$
  select lower(translate(
    regexp_replace(trim(coalesce(p_cevap, '')), '\s+', ' ', 'g'),
    'İIıŞşĞğÜüÖöÇç',
    'iiissgguuoocc'
  ))
$$;

-- Giriş yapmış kullanıcı kendi sorusunu belirler/değiştirir; oturumu çalınmış bir hesapta
-- saldırgan soru koyamasın diye mevcut şifre de istenir.
create function public.guvenlik_sorusu_ayarla(p_soru text, p_cevap text, p_sifre text)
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
        kilit_bitis = null,
        guncellenme = now();
end;
$$;

-- Profil sayfası: kullanıcının kendi sorusu (cevap asla döndürülmez)
create function public.guvenlik_sorum()
returns text
language sql stable security definer set search_path = ''
as $$
  select soru from public.guvenlik_sorulari where user_id = (select auth.uid())
$$;

-- Şifremi unuttum, 1. adım: e-postaya ait soru. Hesap yoksa da soru yoksa da null döner.
create function public.guvenlik_sorusu_getir(p_eposta text)
returns text
language sql stable security definer set search_path = ''
as $$
  select g.soru
  from public.guvenlik_sorulari g
  join auth.users u on u.id = g.user_id
  where lower(u.email) = lower(trim(coalesce(p_eposta, '')))
$$;

-- Şifremi unuttum, 2. adım. Yanlış cevap sayacı kalıcı olsun diye hata fırlatmak yerine
-- durum döndürür: tamam | hatali (kalan hak) | kilitli (kalan dakika) | yok
create function public.sifreyi_soruyla_sifirla(p_eposta text, p_cevap text, p_yeni_sifre text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_kayit public.guvenlik_sorulari;
  v_deneme smallint;
begin
  select g.* into v_kayit
  from public.guvenlik_sorulari g
  join auth.users u on u.id = g.user_id
  where lower(u.email) = lower(trim(coalesce(p_eposta, '')))
  for update of g;

  if not found then
    return jsonb_build_object('durum', 'yok');
  end if;

  if v_kayit.kilit_bitis is not null and v_kayit.kilit_bitis > now() then
    return jsonb_build_object(
      'durum', 'kilitli',
      'dakika', ceil(extract(epoch from v_kayit.kilit_bitis - now()) / 60)::int
    );
  end if;

  -- Arayüzdeki kayıt kuralıyla aynı: en az 8 karakter, harf ve rakam
  if p_yeni_sifre is null or char_length(p_yeni_sifre) not between 8 and 72
     or p_yeni_sifre !~ '[[:alpha:]]' or p_yeni_sifre !~ '[0-9]' then
    raise exception 'Yeni şifre en az 8 karakter olmalı; en az bir harf ve bir rakam içermeli.';
  end if;

  if v_kayit.cevap_ozeti <> extensions.crypt(public.guvenlik_cevabi_duzenle(p_cevap), v_kayit.cevap_ozeti) then
    v_deneme := v_kayit.hatali_deneme + 1;
    if v_deneme >= 5 then
      update public.guvenlik_sorulari
        set hatali_deneme = 0, kilit_bitis = now() + interval '15 minutes'
        where user_id = v_kayit.user_id;
      return jsonb_build_object('durum', 'kilitli', 'dakika', 15);
    end if;
    update public.guvenlik_sorulari set hatali_deneme = v_deneme where user_id = v_kayit.user_id;
    return jsonb_build_object('durum', 'hatali', 'kalan', 5 - v_deneme);
  end if;

  update auth.users
    set encrypted_password = extensions.crypt(p_yeni_sifre, extensions.gen_salt('bf', 10)),
        updated_at = now()
    where id = v_kayit.user_id;
  update public.guvenlik_sorulari
    set hatali_deneme = 0, kilit_bitis = null
    where user_id = v_kayit.user_id;

  -- Eski şifreyle açılmış oturumlar kapansın (tablolar yalnız gerçek Supabase Auth'ta var)
  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = $1' using v_kayit.user_id;
  end if;
  if to_regclass('auth.refresh_tokens') is not null then
    execute 'delete from auth.refresh_tokens where user_id = $1' using v_kayit.user_id::text;
  end if;

  return jsonb_build_object('durum', 'tamam');
end;
$$;

revoke execute on function public.guvenlik_cevabi_duzenle(text) from public, anon, authenticated;
revoke execute on function public.guvenlik_sorusu_ayarla(text, text, text) from public, anon;
revoke execute on function public.guvenlik_sorum() from public, anon;
revoke execute on function public.guvenlik_sorusu_getir(text) from public;
revoke execute on function public.sifreyi_soruyla_sifirla(text, text, text) from public;

grant execute on function public.guvenlik_sorusu_ayarla(text, text, text) to authenticated;
grant execute on function public.guvenlik_sorum() to authenticated;
grant execute on function public.guvenlik_sorusu_getir(text) to anon, authenticated;
grant execute on function public.sifreyi_soruyla_sifirla(text, text, text) to anon, authenticated;
