-- =====================================================================
-- H-01 devamı: Kilitli hesap için dönen "kilitli" / "kalici_kilit" yanıtı, 5 yanlış denemeden
-- sonra hesabın var olduğunu belli ediyordu. Kilitler (H-02) aynen çalışır; dışarıya her
-- başarısız durumda aynı yanıt döner. Kilit kuralını arayüzdeki mesaj herkese aynı şekilde anlatır.
-- =====================================================================

create or replace function public.sifreyi_soruyla_sifirla(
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

  -- Hesap yoksa, sorusu yoksa ya da kilitliyse yanıt aynıdır. Özet yine de hesaplanır ki
  -- yanıt süresinden de anlaşılmasın.
  if v_kayit.user_id is null
     or v_kayit.kalici_kilit
     or coalesce(v_kayit.kilit_bitis > now(), false) then
    perform extensions.crypt(coalesce(p_cevap, ''), extensions.gen_salt('bf', 10));
    return jsonb_build_object('durum', 'hatali');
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
        return jsonb_build_object('durum', 'hatali');
      end if;
      v_dakika := case v_kilit_sayisi when 1 then 15 when 2 then 60 else 360 end;
      update public.guvenlik_sorulari
        set hatali_deneme = v_deneme,
            kilit_sayisi = v_kilit_sayisi,
            kilit_bitis = now() + make_interval(mins => v_dakika)
        where user_id = v_kayit.user_id;
      return jsonb_build_object('durum', 'hatali');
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
