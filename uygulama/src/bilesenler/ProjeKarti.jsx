import { Link } from "react-router-dom";
import { DURUM_SINIFI, DURUM_YAZISI } from "../lib/metin";
import { useOturum } from "../baglam/OturumBaglami";
import { basvurulabilirMi } from "../lib/basvuru";
import { useBasvurularim } from "../lib/useBasvurularim";

// Kartın altındaki "Başvur" düğmesi: ziyaretçiyi girişe, öğrenciyi proje sayfasındaki forma götürür
function BasvurDugmesi({ proje }) {
  const { profil, kullanici, yukleniyor } = useOturum();
  const durumlar = useBasvurularim();
  // Oturum yüklenirken yanlış düğme (ziyaretçi düğmesi) bir an görünmesin
  if (yukleniyor || (kullanici && !profil)) return null;
  if (!basvurulabilirMi(proje, profil, kullanici?.email)) return null;

  const formAdresi = `/projeler/${proje.id}#basvur`;
  if (!profil)
    return (
      <Link to="/giris" state={{ geri: formAdresi }} className="buton buton-kucuk">
        Başvur
      </Link>
    );
  if (durumlar[proje.id] === "pending")
    return (
      <Link to={formAdresi} className="buton buton-kucuk buton-cizgili">
        Başvuruldu
      </Link>
    );
  return (
    <Link to={formAdresi} className="buton buton-kucuk">
      Başvur
    </Link>
  );
}

export default function ProjeKarti({ proje, ek }) {
  const dolu = proje.uyeSayisi >= proje.takimBuyuklugu;

  return (
    <article className="kart">
      <span className={`durum ${DURUM_SINIFI[proje.durum]}`}>{DURUM_YAZISI[proje.durum]}</span>
      <h3>{proje.baslik}</h3>
      <p>{proje.aciklama}</p>
      {ek}
      <div className="etiketler">
        {proje.beceriler.map((b) => (
          <span key={b.id}>{b.ad}</span>
        ))}
      </div>
      <div className="kart-alt">
        <span className={dolu ? "takim-dolu" : undefined}>
          Takım: {proje.uyeSayisi} / {proje.takimBuyuklugu}
          {dolu && " (dolu)"}
        </span>
        <div className="buton-satiri">
          <Link
            to={`/projeler/${proje.id}`}
            className="buton buton-kucuk buton-cizgili"
            aria-label={`${proje.baslik} projesini incele`}
          >
            İncele
          </Link>
          <BasvurDugmesi proje={proje} />
        </div>
      </div>
    </article>
  );
}
