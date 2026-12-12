// Öğrenci numaralı e-postası olan yönetici projelere başvurabilir; personel e-postalı yönetici başvuramaz
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { veritabaniOlustur, kullaniciEkle, olarak, ogrenciMeta, mentorMeta } from "./ortam.mjs";

let db, lider, ogrenciYonetici, personelYonetici, proje;

const basvur = (kim) =>
  olarak(
    db,
    kim,
    "insert into public.applications (project_id, student_id, message) values ($1, $2, 'Bu projede veritabanı tarafında çalışmak isterim.')",
    [proje, kim],
  );

before(async () => {
  db = await veritabaniOlustur();
  lider = await kullaniciEkle(db, "240502130@kocaelisaglik.edu.tr", ogrenciMeta("Proje Lideri"));
  ogrenciYonetici = await kullaniciEkle(
    db,
    "240502131@kocaelisaglik.edu.tr",
    ogrenciMeta("Yönetici Öğrenci"),
  );
  personelYonetici = await kullaniciEkle(
    db,
    "yonetim.test@kocaelisaglik.edu.tr",
    mentorMeta("Personel Yönetici"),
  );
  await db.query(
    "update public.profiles set role = 'admin', mentor_status = null where id in ($1, $2)",
    [ogrenciYonetici, personelYonetici],
  );
  const beceri = (await db.query("select id from public.skills order by id limit 1")).rows[0].id;
  const { rows } = await olarak(
    db,
    lider,
    "select public.create_project('Kampüs Rehberi', 'Yönetici başvurusu testi için örnek proje.', 4::smallint, null, $1) as id",
    [[beceri]],
  );
  proje = rows[0].id;
});

test("öğrenci numaralı yönetici başvurabilir ve lider kabul edince takıma girer", async () => {
  const { rows } = await basvur(ogrenciYonetici).then(() =>
    db.query("select id from public.applications where student_id = $1", [ogrenciYonetici]),
  );
  await olarak(db, lider, "update public.applications set status = 'accepted' where id = $1", [
    rows[0].id,
  ]);
  const uye = await db.query(
    "select 1 from public.project_members where project_id = $1 and profile_id = $2",
    [proje, ogrenciYonetici],
  );
  assert.equal(uye.rows.length, 1);
});

test("personel e-postalı yönetici başvuramaz ve davet edilemez", async () => {
  await assert.rejects(basvur(personelYonetici), /yalnızca öğrenciler/);
  await assert.rejects(
    olarak(db, lider, "select public.invite_to_project($1, $2)", [proje, personelYonetici]),
    /Yalnızca öğrenciler/,
  );
});

test("öğrenci numaralı yönetici davet edilebilir", async () => {
  const yeni = await kullaniciEkle(
    db,
    "240502132@kocaelisaglik.edu.tr",
    ogrenciMeta("Yeni Yönetici"),
  );
  await db.query("update public.profiles set role = 'admin' where id = $1", [yeni]);
  await olarak(db, lider, "select public.invite_to_project($1, $2)", [proje, yeni]);
  const { rows } = await olarak(db, yeni, "select type from public.notifications");
  assert.deepEqual(rows, [{ type: "project_invite" }]);
});

test("yardımcı fonksiyon API'den çağrılamaz", async () => {
  await assert.rejects(
    olarak(db, lider, "select public.can_apply_as_student($1)", [lider]),
    /permission denied/,
  );
});
