import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { useOturum } from "../baglam/OturumBaglami";
import { becerileriGetir } from "../api/beceriler";
import { becerileriKaydet, hesabiSil, profilGuncelle } from "../api/profiller";
import { soruAyarla, sorumuGetir } from "../api/guvenlik";
import {
  BOLUMLER,
  GUVENLIK_SORULARI,
  UZMANLIK_ALANLARI,
  guvenlikSorusuSemasi,
  profilSemalari,
} from "../lib/dogrulama";
import FormAlani from "../bilesenler/FormAlani";
import BeceriSecici from "../bilesenler/BeceriSecici";
import { Yukleniyor } from "../bilesenler/Durumlar";

const ROL_ADI = { student: "Öğrenci", mentor: "Mentör", admin: "Yönetici" };

function ProfilFormu({ profil, onKaydet }) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isDirty },
    reset,
  } = useForm({
    resolver: zodResolver(profilSemalari[profil.rol]),
    defaultValues: {
      adSoyad: profil.adSoyad,
      hakkinda: profil.hakkinda,
      bolum: profil.bolum ?? "",
      sinif: profil.sinif ? String(profil.sinif) : "",
      unvan: profil.unvan ?? "",
      uzmanlik: profil.uzmanlik ?? "",
      deneyimYili: profil.deneyimYili ?? undefined,
      kapasite: profil.kapasite ?? 2,
    },
  });

  async function gonder(veri) {
    try {
      await profilGuncelle(profil.id, { ...veri, rol: profil.rol });
      await onKaydet();
      reset(veri);
      toast.success("Profilin güncellendi.");
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit(gonder)} noValidate>
      <FormAlani id="adSoyad" etiket="Ad Soyad" hata={errors.adSoyad}>
        <input type="text" autoComplete="name" {...register("adSoyad")} />
      </FormAlani>

      {profil.rol === "student" && (
        <div className="iki-sutun">
          <div>
            <FormAlani id="bolum" etiket="Bölüm" hata={errors.bolum}>
              <select {...register("bolum")}>
                <option value="">Seçiniz</option>
                {BOLUMLER.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </FormAlani>
          </div>
          <div>
            <FormAlani id="sinif" etiket="Sınıf" hata={errors.sinif}>
              <select {...register("sinif")}>
                <option value="">Seçiniz</option>
                {["1", "2", "3", "4", "5", "6"].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </FormAlani>
          </div>
        </div>
      )}

      {profil.rol === "mentor" && (
        <>
          <FormAlani id="unvan" etiket="Unvan" hata={errors.unvan}>
            <input type="text" {...register("unvan")} />
          </FormAlani>
          <FormAlani id="uzmanlik" etiket="Uzmanlık alanı" hata={errors.uzmanlik}>
            <select {...register("uzmanlik")}>
              <option value="">Seçiniz</option>
              {UZMANLIK_ALANLARI.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </FormAlani>
          <div className="iki-sutun">
            <div>
              <FormAlani id="deneyimYili" etiket="Deneyim (yıl)" hata={errors.deneyimYili}>
                <input
                  type="number"
                  min="1"
                  max="50"
                  {...register("deneyimYili", { valueAsNumber: true })}
                />
              </FormAlani>
            </div>
            <div>
              <FormAlani id="kapasite" etiket="Aynı anda kaç proje?" hata={errors.kapasite}>
                <input
                  type="number"
                  min="1"
                  max="5"
                  {...register("kapasite", { valueAsNumber: true })}
                />
              </FormAlani>
            </div>
          </div>
        </>
      )}

      <FormAlani
        id="hakkinda"
        etiket="Hakkında"
        hata={errors.hakkinda}
        ipucu="Kendini, ilgi alanlarını ve hedeflerini kısaca anlat."
      >
        <textarea rows="4" {...register("hakkinda")} />
      </FormAlani>

      <button type="submit" className="buton ust-bosluk" disabled={isSubmitting || !isDirty}>
        {isSubmitting ? "Kaydediliyor..." : "Bilgileri Kaydet"}
      </button>
    </form>
  );
}

function BecerilerBolumu({ profil, onKaydet }) {
  const tumBeceriler = useQuery({ queryKey: ["beceriler"], queryFn: becerileriGetir });
  const [secili, setSecili] = useState(profil.beceriler);
  const [kaydediliyor, setKaydediliyor] = useState(false);

  const anahtar = (liste) =>
    JSON.stringify([...liste].sort((a, b) => a.id - b.id).map((b) => [b.id, b.seviye]));
  const degisti = anahtar(secili) !== anahtar(profil.beceriler);

  async function kaydet() {
    setKaydediliyor(true);
    try {
      await becerileriKaydet(secili);
      await onKaydet();
      toast.success("Becerilerin kaydedildi.");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setKaydediliyor(false);
    }
  }

  if (tumBeceriler.isPending) return <Yukleniyor />;

  return (
    <>
      <p className="soluk">
        Proje önerileri bu becerilere ve seviyelerine göre hesaplanır. 1: başlangıç, 5: uzman.
      </p>
      <BeceriSecici tumBeceriler={tumBeceriler.data ?? []} secili={secili} onChange={setSecili} />
      <button
        type="button"
        className="buton ust-bosluk"
        onClick={kaydet}
        disabled={!degisti || kaydediliyor}
      >
        {kaydediliyor ? "Kaydediliyor..." : "Becerileri Kaydet"}
      </button>
    </>
  );
}

// Şifremi unuttum için güvenlik sorusu: cevap gösterilmez, yalnız yenisi belirlenir
function GuvenlikSorusuBolumu() {
  const soru = useQuery({ queryKey: ["guvenlik-sorum"], queryFn: sorumuGetir });
  const [duzenleniyor, setDuzenleniyor] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(guvenlikSorusuSemasi) });

  async function kaydet(veri) {
    try {
      await soruAyarla(veri);
      toast.success("Güvenlik sorun kaydedildi.");
      reset();
      setDuzenleniyor(false);
      soru.refetch();
    } catch (e) {
      toast.error(e.message);
    }
  }

  if (soru.isPending) return <Yukleniyor />;

  if (!duzenleniyor)
    return (
      <>
        {soru.data ? (
          <p>
            Sorun: <strong>{soru.data}</strong>
          </p>
        ) : (
          <p className="uyari-kutusu" role="status">
            Henüz güvenlik sorun yok. Şifreni unutursan sıfırlayabilmek için bir soru belirle.
          </p>
        )}
        <button type="button" className="buton buton-cizgili" onClick={() => setDuzenleniyor(true)}>
          {soru.data ? "Soruyu Değiştir" : "Güvenlik Sorusu Belirle"}
        </button>
      </>
    );

  return (
    <form className="form" onSubmit={handleSubmit(kaydet)} noValidate>
      <FormAlani id="guvenlikSorusu" etiket="Güvenlik sorusu" hata={errors.guvenlikSorusu}>
        <select defaultValue={soru.data ?? ""} {...register("guvenlikSorusu")}>
          <option value="">Seçiniz</option>
          {GUVENLIK_SORULARI.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </FormAlani>
      <FormAlani
        id="guvenlikCevabi"
        etiket="Cevabın"
        hata={errors.guvenlikCevabi}
        ipucu="Büyük/küçük harf önemli değil."
      >
        <input type="text" autoComplete="off" {...register("guvenlikCevabi")} />
      </FormAlani>
      <FormAlani
        id="mevcutSifre"
        etiket="Mevcut şifren"
        hata={errors.mevcutSifre}
        ipucu="Hesabını korumak için soruyu değiştirirken şifren de sorulur."
      >
        <input type="password" autoComplete="current-password" {...register("mevcutSifre")} />
      </FormAlani>
      <div className="buton-satiri">
        <button type="submit" className="buton" disabled={isSubmitting}>
          Kaydet
        </button>
        <button
          type="button"
          className="buton buton-cizgili"
          onClick={() => {
            reset();
            setDuzenleniyor(false);
          }}
        >
          Vazgeç
        </button>
      </div>
    </form>
  );
}

export default function Profil() {
  const { profil, profilYenile, kullanici } = useOturum();
  const navigate = useNavigate();
  const [silmeAcik, setSilmeAcik] = useState(false);
  const [silmeSifresi, setSilmeSifresi] = useState("");
  const [siliniyor, setSiliniyor] = useState(false);

  if (!profil)
    return (
      <div className="kapsayici">
        <Yukleniyor />
      </div>
    );

  async function sil(e) {
    e.preventDefault();
    if (!silmeSifresi) {
      toast.error("Devam etmek için mevcut şifreni gir.");
      return;
    }
    const onay = window.confirm(
      "Hesabın ve tüm verilerin (profilin, becerilerin, oluşturduğun projeler, başvuruların ve mesajların) kalıcı olarak silinecek. Bu işlem geri alınamaz. Devam etmek istiyor musun?",
    );
    if (!onay) return;
    setSiliniyor(true);
    try {
      await hesabiSil(silmeSifresi);
      toast.success("Hesabın silindi.");
      navigate("/", { replace: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSiliniyor(false);
    }
  }

  return (
    <div className="kapsayici dar-sayfa">
      <div className="sayfa-baslik">
        <h1>Profilim</h1>
        <p>
          {ROL_ADI[profil.rol]} &middot; {kullanici.email}
        </p>
      </div>

      {profil.rol === "mentor" && profil.mentorDurumu === "pending" && (
        <p className="bilgi-kutusu alt-bosluk" role="status">
          Mentör hesabın <strong>yönetici onayı bekliyor</strong>. Onaylandıktan sonra mentörler
          listesinde görünür ve mentörlük talebi alabilirsin.
        </p>
      )}
      {profil.rol === "mentor" && profil.mentorDurumu === "rejected" && (
        <p className="uyari-kutusu alt-bosluk" role="status">
          Mentör başvurun onaylanmadı. Bilgilerini güncelleyip yöneticiyle iletişime geçebilirsin.
        </p>
      )}

      <section className="panel alt-bosluk" aria-labelledby="bilgiler-baslik">
        <h2 id="bilgiler-baslik">Profil Bilgileri</h2>
        <ProfilFormu profil={profil} onKaydet={profilYenile} />
      </section>

      <section className="panel alt-bosluk" aria-labelledby="beceriler-baslik">
        <h2 id="beceriler-baslik">
          {profil.rol === "mentor" ? "Uzmanlık Alanlarım" : "Becerilerim"}
        </h2>
        <BecerilerBolumu profil={profil} onKaydet={profilYenile} />
      </section>

      <section className="panel alt-bosluk" aria-labelledby="guvenlik-baslik">
        <h2 id="guvenlik-baslik">Güvenlik Sorusu</h2>
        <GuvenlikSorusuBolumu />
      </section>

      <section className="panel tehlikeli-bolge" aria-labelledby="hesap-baslik">
        <h2 id="hesap-baslik">Hesabı Sil</h2>
        <p className="soluk">
          KVKK kapsamında hesabını ve tüm kişisel verilerini kalıcı olarak silebilirsin.
        </p>
        {!silmeAcik ? (
          <button type="button" className="buton buton-tehlike" onClick={() => setSilmeAcik(true)}>
            Hesabımı Sil
          </button>
        ) : (
          <form className="form ust-bosluk" onSubmit={sil}>
            <label htmlFor="hesap-sil-sifre">Mevcut şifren</label>
            <input
              id="hesap-sil-sifre"
              type="password"
              autoComplete="current-password"
              required
              value={silmeSifresi}
              onChange={(e) => setSilmeSifresi(e.target.value)}
            />
            <small className="ipucu">
              Hesabını kalıcı olarak silmek için mevcut şifreni yeniden doğrulamalısın.
            </small>
            <div className="buton-satiri ust-bosluk">
              <button type="submit" className="buton buton-tehlike" disabled={siliniyor}>
                {siliniyor ? "Siliniyor..." : "Kalıcı Olarak Sil"}
              </button>
              <button
                type="button"
                className="buton buton-cizgili"
                onClick={() => {
                  setSilmeAcik(false);
                  setSilmeSifresi("");
                }}
              >
                Vazgeç
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
