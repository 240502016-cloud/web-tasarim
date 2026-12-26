-- =====================================================================
-- QA Raporu (H-13, H-14):
-- Mentör sayısal alan sınırlarının arayüzle eşitlenmesi ve Ad Soyad kuralı
-- =====================================================================

-- H-13: Arayüz (1–50 yıl, 1–5 kapasite) ve veritabanı sınırları birebir aynı olsun
-- (NOT VALID: mevcut eski test kayıtlarını bozmadan tüm yeni ekleme/güncellemeleri zorlar)
alter table public.profiles
  drop constraint if exists profiles_experience_years_check,
  drop constraint if exists profiles_mentor_capacity_check;

alter table public.profiles
  add constraint profiles_experience_years_check
    check (experience_years between 1 and 50) not valid,
  add constraint profiles_mentor_capacity_check
    check (mentor_capacity between 1 and 5) not valid;

-- H-14: Ad Soyad alanında en az 2 harf bulunsun ('123', '....' gibi anlamsız değerler engellensin)
alter table public.profiles
  drop constraint if exists profiles_full_name_harf_check;

alter table public.profiles
  add constraint profiles_full_name_harf_check
    check (full_name ~ '[A-Za-zÇĞİÖŞÜçğıöşü].*[A-Za-zÇĞİÖŞÜçğıöşü]') not valid;
