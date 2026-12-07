// Şifremi unuttum: güvenlik sorusuyla şifre sıfırlama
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

const sifirla = (eposta, cevap, yeni) =>
  olarak(db, null, "select public.sifreyi_soruyla_sifirla($1, $2, $3) as s", [
    eposta,
    cevap,
    yeni,
  ]).then((r) => r.rows[0].s);

before(async () => {
  db = await veritabaniOlustur();
  ayse = await kullaniciEkle(db, AYSE, ogrenciMeta("Ayşe Yılmaz"));
  mehmet = await kullaniciEkle(db, "240502017@kocaelisaglik.edu.tr", ogrenciMeta("Mehmet Kaya"));
  await sifreAyarla(ayse, "eskiSifre1");
  await sifreAyarla(mehmet, "mehmet123");
});

test("soru yalnız giriş yapan kullanıcı tarafından, mevcut şifreyle belirlenir", async () => {
  await assert.rejects(
    olarak(db, null, "select public.guvenlik_sorusu_ayarla($1, 'Yılmaz', 'eskiSifre1')", [SORU]),
    /permission denied/,
  );
  await assert.rejects(
    olarak(db, ayse, "select public.guvenlik_sorusu_ayarla($1, 'Yılmaz', 'yanlis')", [SORU]),
    /Mevcut şifren hatalı/,
  );
  await assert.rejects(
    olarak(db, ayse, "select public.guvenlik_sorusu_ayarla($1, 'Y', 'eskiSifre1')", [SORU]),
    /2 ile 100/,
  );
  await olarak(db, ayse, "select public.guvenlik_sorusu_ayarla($1, '  YILMAZ ', 'eskiSifre1')", [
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
  const { rows } = await db.query("select cevap_ozeti from public.guvenlik_sorulari");
  assert.match(rows[0].cevap_ozeti, /^\$2a\$/);
  assert.doesNotMatch(rows[0].cevap_ozeti, /yilmaz/i);
});

test("ziyaretçi e-postayla soruyu görür; sorusu olmayan hesap için null döner", async () => {
  const soru = (e) =>
    olarak(db, null, "select public.guvenlik_sorusu_getir($1) as s", [e]).then((r) => r.rows[0].s);
  assert.equal(await soru(" 240502016@KOCAELISAGLIK.edu.tr "), SORU);
  assert.equal(await soru("240502017@kocaelisaglik.edu.tr"), null);
  assert.equal(await soru("yok@kocaelisaglik.edu.tr"), null);
  assert.deepEqual(await sifirla("240502017@kocaelisaglik.edu.tr", "x", "yeniSifre9"), {
    durum: "yok",
  });
});

test("zayıf yeni şifre reddedilir ve deneme hakkı yemez", async () => {
  await assert.rejects(sifirla(AYSE, "yılmaz", "abc"), /en az 8 karakter/);
  await assert.rejects(sifirla(AYSE, "yılmaz", "sadeceharf"), /en az 8 karakter/);
  const { rows } = await db.query("select hatali_deneme from public.guvenlik_sorulari");
  assert.equal(rows[0].hatali_deneme, 0);
});

test("doğru cevap (büyük/küçük harf ve Türkçe karakter farkı önemsiz) şifreyi değiştirir", async () => {
  assert.deepEqual(await sifirla(AYSE, "yanlış", "yeniSifre9"), { durum: "hatali", kalan: 4 });
  assert.deepEqual(await sifirla(AYSE, "yılmaz", "yeniSifre9"), { durum: "tamam" });
  assert.equal(await sifreDogruMu(ayse, "yeniSifre9"), true);
  assert.equal(await sifreDogruMu(ayse, "eskiSifre1"), false);
  const { rows } = await db.query("select hatali_deneme from public.guvenlik_sorulari");
  assert.equal(rows[0].hatali_deneme, 0, "başarılı sıfırlama sayacı sıfırlar");
});

test("5 yanlış cevaptan sonra hesap 15 dakika kilitlenir; doğru cevap da kabul edilmez", async () => {
  for (let i = 4; i >= 1; i--) {
    assert.deepEqual(await sifirla(AYSE, "tahmin", "baskaSifre1"), { durum: "hatali", kalan: i });
  }
  assert.deepEqual(await sifirla(AYSE, "tahmin", "baskaSifre1"), { durum: "kilitli", dakika: 15 });
  const kilitli = await sifirla(AYSE, "yılmaz", "baskaSifre1");
  assert.equal(kilitli.durum, "kilitli");
  assert.equal(await sifreDogruMu(ayse, "yeniSifre9"), true, "şifre değişmedi");

  // Kilit süresi dolunca tekrar denenebilir
  await db.query("update public.guvenlik_sorulari set kilit_bitis = now() - interval '1 second'");
  assert.deepEqual(await sifirla(AYSE, "Yılmaz", "baskaSifre1"), { durum: "tamam" });
});

test("hesap silinince güvenlik sorusu da silinir", async () => {
  await olarak(db, ayse, "select public.delete_my_account()");
  const { rows } = await db.query("select count(*)::int as n from public.guvenlik_sorulari");
  assert.equal(rows[0].n, 0);
});
