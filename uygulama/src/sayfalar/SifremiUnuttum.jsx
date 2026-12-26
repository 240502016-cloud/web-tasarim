import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { supabase, hataMetni } from "../lib/supabase";
import { soruylaSifirla } from "../api/guvenlik";
import { GUVENLIK_SORULARI, SIFRE_IPUCU, soruylaSifirlamaSemasi } from "../lib/dogrulama";
import FormAlani from "../bilesenler/FormAlani";

// Sunucuda e-posta gönderimi (SMTP) ayarlanınca .env'de VITE_EPOSTA_SIFIRLAMA=true yapılır
const EPOSTA_ACIK = import.meta.env.VITE_EPOSTA_SIFIRLAMA === "true";
const NOTR_HATA =
  "E-posta adresi, güvenlik sorusu veya cevap doğrulanamadı. Bilgilerini kontrol edip tekrar dene.";

export default function SifremiUnuttum() {
  const navigate = useNavigate();
  const [epostaGonderildi, setEpostaGonderildi] = useState(false);
  const [epostaGonderiliyor, setEpostaGonderiliyor] = useState(false);
  const [hata, setHata] = useState("");
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(soruylaSifirlamaSemasi) });

  async function gonder(veri) {
    setHata("");
    try {
      const sonuc = await soruylaSifirla(
        veri.eposta,
        veri.guvenlikSorusu,
        veri.cevap,
        veri.sifre,
      );
      if (sonuc.durum === "tamam") {
        toast.success("Şifren değiştirildi. Yeni şifrenle giriş yapabilirsin.");
        navigate("/giris", { replace: true });
      } else if (sonuc.durum === "kalici_kilit") {
        setHata(
          "Çok fazla başarısız deneme nedeniyle güvenlik sorusuyla sıfırlama kilitlendi. Şifreni sıfırlamak için platform yöneticisine başvur.",
        );
      } else if (sonuc.durum === "kilitli") {
        setHata(`Çok fazla yanlış deneme yapıldı. ${sonuc.dakika} dakika sonra tekrar dene.`);
      } else {
        setHata(NOTR_HATA);
      }
    } catch (e) {
      setHata(hataMetni(e));
    }
  }

  async function epostaGonder() {
    const eposta = (getValues("eposta") ?? "").trim();
    if (!eposta) {
      setHata("Önce KOSTÜ e-posta adresini yaz.");
      return;
    }
    setHata("");
    setEpostaGonderiliyor(true);
    const { error } = await supabase.auth.resetPasswordForEmail(eposta, {
      redirectTo: `${window.location.origin}/sifre-yenile`,
    });
    setEpostaGonderiliyor(false);
    if (error) {
      setHata(hataMetni(error));
    } else {
      setEpostaGonderildi(true);
    }
  }

  return (
    <div className="kapsayici dar-form">
      <div className="sayfa-baslik">
        <h1>Şifremi Unuttum</h1>
        <p>E-posta adresini, kayıtta seçtiğin güvenlik sorusunu ve cevabını girerek yeni şifre belirle.</p>
      </div>

      <div className="panel">
        {epostaGonderildi ? (
          <p role="status">
            Bu adrese kayıtlı bir hesap varsa şifre yenileme bağlantısı gönderildi. Gelen kutunu (ve
            gereksiz klasörünü) kontrol et.
          </p>
        ) : (
          <form className="form" onSubmit={handleSubmit(gonder)} noValidate>
            {hata && (
              <p className="uyari-kutusu" role="alert">
                {hata}
              </p>
            )}
            <FormAlani id="eposta" etiket="KOSTÜ e-postası" hata={errors.eposta}>
              <input type="email" autoComplete="email" {...register("eposta")} />
            </FormAlani>
            <FormAlani id="guvenlikSorusu" etiket="Güvenlik sorusu" hata={errors.guvenlikSorusu}>
              <select {...register("guvenlikSorusu")}>
                <option value="">Seçiniz</option>
                {GUVENLIK_SORULARI.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </FormAlani>
            <FormAlani id="cevap" etiket="Cevabın" hata={errors.cevap}>
              <input type="text" autoComplete="off" {...register("cevap")} />
            </FormAlani>
            <FormAlani id="sifre" etiket="Yeni şifre" hata={errors.sifre} ipucu={SIFRE_IPUCU}>
              <input type="password" autoComplete="new-password" {...register("sifre")} />
            </FormAlani>
            <FormAlani id="sifreTekrar" etiket="Yeni şifre (tekrar)" hata={errors.sifreTekrar}>
              <input type="password" autoComplete="new-password" {...register("sifreTekrar")} />
            </FormAlani>
            <button type="submit" className="buton buton-tam ust-bosluk" disabled={isSubmitting}>
              {isSubmitting ? "Kontrol ediliyor..." : "Şifreyi Değiştir"}
            </button>
            {EPOSTA_ACIK && (
              <button
                type="button"
                className="buton buton-cizgili buton-tam ust-bosluk"
                disabled={epostaGonderiliyor}
                onClick={epostaGonder}
              >
                Bağlantıyı e-postayla gönder
              </button>
            )}
          </form>
        )}
        <p className="ust-bosluk">
          <Link to="/giris" className="icerik-linki">
            Giriş sayfasına dön
          </Link>
        </p>
      </div>
    </div>
  );
}
