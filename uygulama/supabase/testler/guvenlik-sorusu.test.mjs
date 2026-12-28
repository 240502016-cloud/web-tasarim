// Şifremi unuttum: güvenlik sorusuyla şifre sıfırlama (H-01, H-02, H-03, H-05, H-06)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { veritabaniOlustur, kullaniciEkle, olarak, ogrenciMeta } from "./ortam.mjs";

let db, ayse, mehmet;
const AYSE = "240502016@kocaelisaglik.edu.tr";
const SORU = "İlkokul öğretmeninin soyadı ne?";

async function sifreAyarla(id, sifre) {
  await db.query(
    "update auth.users set encrypted_password = extensions.crypt($1, extensions.gen_salt('bf', 4)) where id = $2",
    [sifre, id],
  );
}

async function sifreDogruMu(id, sifre) {
  const { rows } = await db.query(
    "select encrypted_password = extensions.crypt($1, encrypted_password) as dogru from auth.users where id = $2",
    [sifre, id],
  );
  return rows[0].dogru;
}

const sifirla = (eposta, cevap, yeni, soru = SORU) =>
  olarak(db, null, "select public.sifreyi_soruyla_sifirla($1, $2, $3, $4) as s", [
    eposta,
    cevap,
    yeni,
    soru,
  ]).then((r) => r.rows[0].s);

before(async () => {
  db = await veritabaniOlustur();
  ayse = await kullaniciEkle(db, AYSE, ogrenciMeta("Ayşe Yılmaz"));
  mehmet = await kullaniciEkle(db, "240502017@kocaelisaglik.edu.tr", ogrenciMeta("Mehmet Kaya"));
  await sifreAyarla(ayse, "EskiSifre1");
  await sifreAyarla(mehmet, "Mehmet123");
});

test("kayıtta güvenlik sorusu atomik olarak kaydedilir (H-03)", async () => {
  const zeynep = await kullaniciEkle(db, "240502018@kocaelisaglik.edu.tr", {
    ...ogrenciMeta("Zeynep Demir"),
    security_question: "Doğduğun şehir neresi?",
    security_answer: "Kocaeli",
  });
  const { rows } = await olarak(db, zeynep, "select public.guvenlik_sorum() as soru");
  assert.equal(rows[0].soru, "Doğduğun şehir neresi?");

  // Düz metin cevap auth.users içinde (ve oturum anahtarında) kalmaz, diğer bilgiler durur
  const { rows: u } = await db.query(
    "select raw_user_meta_data as m from auth.users where id = $1",
    [zeynep],
  );
  assert.equal("security_answer" in u[0].m, false);
  assert.equal("security_question" in u[0].m, false);
  assert.equal(u[0].m.full_name, "Zeynep Demir");
});

test("soru yalnız giriş yapan kullanıcı tarafından, mevcut şifreyle belirlenir", async () => {
  await assert.rejects(
    olarak(db, null, "select public.guvenlik_sorusu_ayarla($1, 'Yılmaz', 'EskiSifre1')", [SORU]),
    /permission denied/,
  );
  await assert.rejects(
    olarak(db, ayse, "select public.guvenlik_sorusu_ayarla($1, 'Yılmaz', 'yanlis')", [SORU]),
    /Mevcut şifren hatalı/,
  );
  await assert.rejects(
    olarak(db, ayse, "select public.guvenlik_sorusu_ayarla($1, 'Y', 'EskiSifre1')", [SORU]),
    /2 ile 100/,
  );
  await olarak(db, ayse, "select public.guvenlik_sorusu_ayarla($1, '  YILMAZ ', 'EskiSifre1')", [
    SORU,
  ]);
  const { rows } = await olarak(db, ayse, "select public.guvenlik_sorum() as soru");
  assert.equal(rows[0].soru, SORU);
});

test("cevaplar tabloya API'den okunamaz ve düz metin saklanmaz", async () => {
  for (const kim of [null, ayse]) {
    await assert.rejects(
      olarak(db, kim, "select * from public.guvenlik_sorulari"),
      /permission denied/,
    );
  }
  const { rows } = await db.query(
    "select cevap_ozeti from public.guvenlik_sorulari where user_id = $1",
    [ayse],
  );
  assert.match(rows[0].cevap_ozeti, /^\$2a\$/);
  assert.doesNotMatch(rows[0].cevap_ozeti, /yilmaz/i);
});

test("guvenlik_sorusu_getir dışarıdan çağrılamaz ve olmayan hesap nötr yanıt verir (H-01)", async () => {
  await assert.rejects(
    olarak(db, null, "select public.guvenlik_sorusu_getir($1)", [AYSE]),
    /permission denied/,
  );
  assert.deepEqual(await sifirla("240502017@kocaelisaglik.edu.tr", "x", "YeniSifre9"), {
    durum: "hatali",
  });
  assert.deepEqual(await sifirla("yok@kocaelisaglik.edu.tr", "x", "YeniSifre9"), {
    durum: "hatali",
  });
});

test("zayıf yeni şifre reddedilir ve deneme hakkı yemez (H-05)", async () => {
  await assert.rejects(sifirla(AYSE, "yılmaz", "abc"), /en az 8 karakter/);
  await assert.rejects(sifirla(AYSE, "yılmaz", "aaaaaaa1"), /büyük harf/);
  await assert.rejects(sifirla(AYSE, "yılmaz", "SadeceHarf"), /rakam/);
  const { rows } = await db.query(
    "select hatali_deneme from public.guvenlik_sorulari where user_id = $1",
    [ayse],
  );
  assert.equal(rows[0].hatali_deneme, 0);
});

test("doğru soru ve cevap şifreyi değiştirir; yanlış soru reddedilir", async () => {
  assert.deepEqual(await sifirla(AYSE, "yılmaz", "YeniSifre9", "Doğduğun şehir neresi?"), {
    durum: "hatali",
  });
  assert.deepEqual(await sifirla(AYSE, "yılmaz", "YeniSifre9", SORU), { durum: "tamam" });
  assert.equal(await sifreDogruMu(ayse, "YeniSifre9"), true);
  assert.equal(await sifreDogruMu(ayse, "EskiSifre1"), false);
  const { rows } = await db.query(
    "select hatali_deneme from public.guvenlik_sorulari where user_id = $1",
    [ayse],
  );
  assert.equal(rows[0].hatali_deneme, 0, "başarılı sıfırlama sayacı sıfırlar");
});

test("artan kilit süreleri (15 -> 60 -> 360 dk) ve 20. hatada kalıcı kilit (H-02)", async () => {
  // 1. kilit: 5. yanlışta 15 dk
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(await sifirla(AYSE, "tahmin", "BaskaSifre1"), { durum: "hatali" });
  }
  assert.deepEqual(await sifirla(AYSE, "tahmin", "BaskaSifre1"), { durum: "kilitli", dakika: 15 });
  assert.equal((await sifirla(AYSE, "yılmaz", "BaskaSifre1")).durum, "kilitli");

  // Kilit süresi dolunca sayaç sıfırlanmaz; 10. yanlışta 60 dk kilit
  await db.query(
    "update public.guvenlik_sorulari set kilit_bitis = now() - interval '1 second' where user_id = $1",
    [ayse],
  );
  for (let i = 0; i < 4; i++) {
    assert.deepEqual(await sifirla(AYSE, "tahmin", "BaskaSifre1"), { durum: "hatali" });
  }
  assert.deepEqual(await sifirla(AYSE, "tahmin", "BaskaSifre1"), { durum: "kilitli", dakika: 60 });

  // 15. yanlışta 360 dk kilit
  await db.query(
    "update public.guvenlik_sorulari set kilit_bitis = now() - interval '1 second' where user_id = $1",
    [ayse],
  );
  for (let i = 0; i < 4; i++) {
    await sifirla(AYSE, "tahmin", "BaskaSifre1");
  }
  assert.deepEqual(await sifirla(AYSE, "tahmin", "BaskaSifre1"), { durum: "kilitli", dakika: 360 });

  // 20. yanlışta kalıcı kilit
  await db.query(
    "update public.guvenlik_sorulari set kilit_bitis = now() - interval '1 second' where user_id = $1",
    [ayse],
  );
  for (let i = 0; i < 4; i++) {
    await sifirla(AYSE, "tahmin", "BaskaSifre1");
  }
  assert.deepEqual(await sifirla(AYSE, "tahmin", "BaskaSifre1"), { durum: "kalici_kilit" });
  assert.deepEqual(await sifirla(AYSE, "yılmaz", "BaskaSifre1"), { durum: "kalici_kilit" });
});

test("hesap silme mevcut şifre gerektirir ve güvenlik sorusunu da siler (H-06)", async () => {
  await assert.rejects(
    olarak(db, ayse, "select public.delete_my_account('Yanlis123')"),
    /Mevcut şifren hatalı/,
  );
  await olarak(db, ayse, "select public.delete_my_account('YeniSifre9')");
  const { rows } = await db.query(
    "select count(*)::int as n from public.guvenlik_sorulari where user_id = $1",
    [ayse],
  );
  assert.equal(rows[0].n, 0);
});
