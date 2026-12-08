// Proje liderinin öğrencileri başvurmaya davet etmesi
import { test, before } from "node:test";
import assert from "node:assert/strict";
import {
  veritabaniOlustur,
  kullaniciEkle,
  olarak,
  ogrenciMeta,
  mentorMeta,
  mentoruOnayla,
} from "./ortam.mjs";

let db, lider, elif, can, mentor, proje;

const davetEt = (kim, ogrenci, projeId = proje) =>
  olarak(db, kim, "select public.invite_to_project($1, $2)", [projeId, ogrenci]);

before(async () => {
  db = await veritabaniOlustur();
  lider = await kullaniciEkle(db, "240502120@kocaelisaglik.edu.tr", ogrenciMeta("Proje Lideri"));
  elif = await kullaniciEkle(db, "240502121@kocaelisaglik.edu.tr", ogrenciMeta("Elif Arslan"));
  can = await kullaniciEkle(db, "240502122@kocaelisaglik.edu.tr", ogrenciMeta("Can Öztürk"));
  mentor = await kullaniciEkle(db, "davet.mentor@kocaelisaglik.edu.tr", mentorMeta("Mentör"));
  await mentoruOnayla(db, mentor);
  const beceri = (await db.query("select id from public.skills order by id limit 1")).rows[0].id;
  const { rows } = await olarak(
    db,
    lider,
    "select public.create_project('Kampüs Haritası', 'Davet testi için oluşturulmuş örnek proje.', 3::smallint, null, $1) as id",
    [[beceri]],
  );
  proje = rows[0].id;
});

test("lider öğrenciyi davet eder; öğrenciye bildirim gider", async () => {
  await davetEt(lider, elif);
  const { rows } = await olarak(db, elif, "select type, payload from public.notifications");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, "project_invite");
  assert.equal(rows[0].payload.project_title, "Kampüs Haritası");
  assert.equal(rows[0].payload.name, "Proje Lideri");
});

test("aynı öğrenci aynı projeye ikinci kez davet edilemez", async () => {
  await assert.rejects(davetEt(lider, elif), /zaten davet ettin/);
});

test("lider olmayan davet gönderemez; mentör ve lider davet edilemez", async () => {
  await assert.rejects(davetEt(can, elif), /yalnızca proje lideri/);
  await assert.rejects(davetEt(null, elif), /permission denied/);
  await assert.rejects(davetEt(lider, mentor), /Yalnızca öğrenciler/);
  await assert.rejects(davetEt(lider, lider), /zaten takımda/);
});

test("davetleri yalnız lider ve davet edilen öğrenci görür", async () => {
  const say = async (kim) =>
    (await olarak(db, kim, "select * from public.project_invites")).rows.length;
  assert.equal(await say(lider), 1);
  assert.equal(await say(elif), 1);
  assert.equal(await say(can), 0);
  await assert.rejects(
    olarak(db, null, "select * from public.project_invites"),
    /permission denied/,
  );
  await assert.rejects(
    olarak(
      db,
      lider,
      "insert into public.project_invites (project_id, student_id, invited_by) values ($1, $2, $3)",
      [proje, can, lider],
    ),
    /permission denied/,
  );
});

test("bekleyen başvurusu olan öğrenci davet edilmez; kapalı projeye davet olmaz", async () => {
  await olarak(
    db,
    can,
    "insert into public.applications (project_id, student_id, message) values ($1, $2, 'Bu projede arayüz tarafında çalışmak isterim.')",
    [proje, can],
  );
  await assert.rejects(davetEt(lider, can), /bekleyen bir başvurusu/);

  await olarak(db, lider, "update public.projects set status = 'in_progress' where id = $1", [
    proje,
  ]);
  const yeni = await kullaniciEkle(
    db,
    "240502123@kocaelisaglik.edu.tr",
    ogrenciMeta("Yeni Öğrenci"),
  );
  await assert.rejects(davetEt(lider, yeni), /başvuruya açık/);
});
