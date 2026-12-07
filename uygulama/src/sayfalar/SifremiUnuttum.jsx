import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import { supabase, hataMetni } from "../lib/supabase";
import { soruGetir, soruylaSifirla } from "../api/guvenlik";
import { soruylaSifirlamaSemasi } from "../lib/dogrulama";
import FormAlani from "../bilesenler/FormAlani";

// Sunucuda e-posta gönderimi (SMTP) ayarlanınca .env'de VITE_EPOSTA_SIFIRLAMA=true yapılır
const EPOSTA_ACIK = import.meta.env.VITE_EPOSTA_SIFIRLAMA === "true";
const SIFRE_IPUCU = "En az 8 karakter; en az bir harf ve bir rakam içermeli.";
const SORU_YOK =
  "Bu e-posta adresi için güvenlik sorusu tanımlanmamış. Şifreni sıfırlamak için platform yöneticisine başvur.";

function SoruFormu({ eposta, soru, onGeri }) {
  const navigate = useNavigate();
  const [hata, setHata] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(soruylaSifirlamaSemasi) });

  async function gonder(veri) {
    setHata("");
    try {
      const sonuc = await soruylaSifirla(eposta, veri.cevap, veri.sifre);
      if (sonuc.durum === "tamam") {
        toast.success("Şifren değiştirildi. Yeni şifrenle giriş yapabilirsin.");
        navigate("/giris", { replace: true });
      } else if (sonuc.durum === "hatali") {
        setHata(`Cevap yanlış. ${sonuc.kalan} deneme hakkın kaldı.`);
      } else if (sonuc.durum === "kilitli") {
        setHata(`Çok fazla yanlış deneme yapıldı. ${sonuc.dakika} dakika sonra tekrar dene.`);
      } else {
        setHata(SORU_YOK);
      }
    } catch (e) {
      setHata(hataMetni(e));
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit(gonder)} noValidate>
      {hata && (
        <p className="uyari-kutusu" role="alert">
          {hata}
        </p>
      )}
      <p className="soluk">{eposta}</p>
      <p>
        <strong>{soru}</strong>
      </p>
      <FormAlani id="cevap" etiket="Cevabın" hata={errors.cevap}>
        <input type="text" autoComplete="off" {...register("cevap")} />
      </FormAlani>
      <FormAlani id="sifre" etiket="Yeni şifre" hata={errors.sifre} ipucu={SIFRE_IPUCU}>
        <input type="password" autoComplete="new-password" {...register("sifre")} />
      </FormAlani>
      <FormAlani id="sifreTekrar" etiket="Yeni şifre (tekrar)" hata={errors.sifreTekrar}>
        <input type="password" autoComplete="new-password" {...register("sifreTekrar")} />
      </FormAlani>
      <button type="submit" className="buton buton-tam" disabled={isSubmitting}>
        {isSubmitting ? "Kontrol ediliyor..." : "Şifreyi Değiştir"}
      </button>
      <button type="button" className="metin-dugmesi ust-bosluk" onClick={onGeri}>
        Başka bir e-posta dene
      </button>
    </form>
  );
}

export default function SifremiUnuttum() {
  const [eposta, setEposta] = useState("");
  const [soru, setSoru] = useState(null);
  const [durum, setDurum] = useState("bos"); // bos | bekliyor | soru | gonderildi
  const [hata, setHata] = useState("");

  async function soruyuGetir(e) {
    e.preventDefault();
    setHata("");
    setDurum("bekliyor");
    try {
      const bulunan = await soruGetir(eposta);
      if (bulunan) {
        setSoru(bulunan);
        setDurum("soru");
      } else {
        setHata(SORU_YOK);
        setDurum("bos");
      }
    } catch (err) {
      setHata(hataMetni(err));
      setDurum("bos");
    }
  }

  async function epostaGonder() {
    setHata("");
    setDurum("bekliyor");
    const { error } = await supabase.auth.resetPasswordForEmail(eposta.trim(), {
      redirectTo: `${window.location.origin}/sifre-yenile`,
    });
    if (error) {
      setHata(hataMetni(error));
      setDurum("bos");
    } else {
      setDurum("gonderildi");
    }
  }

  return (
    <div className="kapsayici dar-form">
      <div className="sayfa-baslik">
        <h1>Şifremi Unuttum</h1>
        <p>
          {durum === "soru"
            ? "Güvenlik sorunu cevapla ve yeni şifreni belirle."
            : "E-posta adresini yaz; kayıtta seçtiğin güvenlik sorusuyla yeni şifre belirleyebilirsin."}
        </p>
      </div>

      <div className="panel">
        {durum === "gonderildi" ? (
          <p role="status">
            Bu adrese kayıtlı bir hesap varsa şifre yenileme bağlantısı gönderildi. Gelen kutunu (ve
            gereksiz klasörünü) kontrol et.
          </p>
        ) : durum === "soru" ? (
          <SoruFormu
            eposta={eposta.trim()}
            soru={soru}
            onGeri={() => {
              setSoru(null);
              setDurum("bos");
            }}
          />
        ) : (
          <form className="form" onSubmit={soruyuGetir}>
            {hata && (
              <p className="uyari-kutusu" role="alert">
                {hata}
              </p>
            )}
            <label htmlFor="eposta">KOSTÜ e-postası</label>
            <input
              id="eposta"
              type="email"
              required
              autoComplete="email"
              value={eposta}
              onChange={(e) => setEposta(e.target.value)}
            />
            <button
              type="submit"
              className="buton buton-tam ust-bosluk"
              disabled={durum === "bekliyor"}
            >
              Devam Et
            </button>
            {EPOSTA_ACIK && (
              <button
                type="button"
                className="buton buton-cizgili buton-tam ust-bosluk"
                disabled={durum === "bekliyor" || !eposta.trim()}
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
