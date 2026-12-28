import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { projeleriGetir, projeleriSayfaliGetir } from "../api/projeler";
import { becerileriGetir } from "../api/beceriler";
import ProjeKarti from "../bilesenler/ProjeKarti";
import { BosDurum, HataMesaji, Yukleniyor } from "../bilesenler/Durumlar";
import { projeleriFiltrele, sayfaAraligi } from "../lib/filtre";
import { useOturum } from "../baglam/OturumBaglami";
import { ogrenciGibiMi } from "../lib/basvuru";

const SAYFA_BOYUTU = 12;

export default function Projeler() {
  const [parametreler] = useSearchParams();
  const { profil, kullanici } = useOturum();

  const [aranan, setAranan] = useState(parametreler.get("ara") ?? "");
  const [beceriler, setBeceriler] = useState([]);
  const [durum, setDurum] = useState("tumu");
  const [sadeceBosYer, setSadeceBosYer] = useState(false);
  const [siralama, setSiralama] = useState("yeni");
  const [sayfa, setSayfa] = useState(1);
  // Telefonda filtreler varsayılan olarak kapalı; listeyi itmesin
  const [filtrelerAcik, setFiltrelerAcik] = useState(false);

  // Varsayılan liste ve durum filtresinde sayfalar sunucudan tek tek gelir (H-15). Arama (beceri
  // adları ve Türkçe İ/ı eşleşmesi), beceri ve boş yer filtreleri ile diğer sıralamalar tüm
  // listeye bakmayı gerektirir; bunlar projeleriFiltrele ile tarayıcıda yapılır.
  const sunucuSayfalama =
    !aranan.trim() && beceriler.length === 0 && !sadeceBosYer && siralama === "yeni";

  const beceriListesi = useQuery({ queryKey: ["beceriler"], queryFn: becerileriGetir });

  const sayfaliSorgu = useQuery({
    queryKey: ["projeler-sayfali", sayfa, durum, profil?.id],
    queryFn: () =>
      projeleriSayfaliGetir({
        sayfa,
        sayfaBoyutu: SAYFA_BOYUTU,
        durum,
        kullaniciId: profil?.id ?? null,
      }),
    enabled: sunucuSayfalama,
    placeholderData: keepPreviousData,
  });

  const tumProjeler = useQuery({
    queryKey: ["projeler"],
    queryFn: projeleriGetir,
    enabled: !sunucuSayfalama,
  });

  const tumBeceriler = useMemo(() => {
    const adlar = (beceriListesi.data ?? []).map((b) => b.ad);
    return [...new Set(adlar)].sort((a, b) => a.localeCompare(b, "tr"));
  }, [beceriListesi.data]);

  const filtrelenmis = useMemo(
    () =>
      sunucuSayfalama
        ? []
        : projeleriFiltrele(tumProjeler.data ?? [], {
            aranan,
            beceriler,
            durum,
            sadeceBosYer,
            siralama,
            kullaniciId: profil?.id ?? null,
          }),
    [
      sunucuSayfalama,
      tumProjeler.data,
      aranan,
      beceriler,
      durum,
      sadeceBosYer,
      siralama,
      profil?.id,
    ],
  );

  const aktifSorgu = sunucuSayfalama ? sayfaliSorgu : tumProjeler;
  const toplamSayi = sunucuSayfalama ? (sayfaliSorgu.data?.toplam ?? 0) : filtrelenmis.length;
  const sayfaSayisi = Math.max(1, Math.ceil(toplamSayi / SAYFA_BOYUTU));
  const gecerliSayfa = Math.min(sayfa, sayfaSayisi);
  const gosterilen = sunucuSayfalama
    ? (sayfaliSorgu.data?.projeler ?? [])
    : filtrelenmis.slice((gecerliSayfa - 1) * SAYFA_BOYUTU, gecerliSayfa * SAYFA_BOYUTU);

  const sayfalar = sayfaAraligi(gecerliSayfa, sayfaSayisi);

  // Her filtre değişikliğinde ilk sayfaya dön
  function degistir(ayarla) {
    return (deger) => {
      ayarla(deger);
      setSayfa(1);
    };
  }

  function beceriDegistir(ad, secili) {
    degistir(setBeceriler)(secili ? [...beceriler, ad] : beceriler.filter((b) => b !== ad));
  }

  function temizle() {
    setAranan("");
    setBeceriler([]);
    setDurum("tumu");
    setSadeceBosYer(false);
    setSiralama("yeni");
    setSayfa(1);
  }

  const seciliFiltre = beceriler.length + (durum !== "tumu") + sadeceBosYer;
  const durumSecenekleri = [
    ["tumu", "Tümü"],
    ["open", "Açık"],
    ["in_progress", "Devam ediyor"],
    ["completed", "Tamamlandı"],
    ...(profil ? [["cancelled", "İptal edildi (benim)"]] : []),
  ];

  return (
    <div className="kapsayici">
      <div className="sayfa-baslik baslik-satiri">
        <div>
          <h1>Projeler</h1>
          <p>Becerilerine uygun bir projeye katıl ya da kendi projeni oluştur.</p>
        </div>
        {profil && !profil.askida && ogrenciGibiMi(profil, kullanici?.email) && (
          <Link to="/projeler/yeni" className="buton">
            Proje Oluştur
          </Link>
        )}
      </div>

      <div className="liste-duzeni">
        <aside className="panel filtre-paneli">
          <h2>Filtrele</h2>

          <label className="filtre-etiket" htmlFor="arama">
            Ara
          </label>
          <input
            type="search"
            id="arama"
            value={aranan}
            onChange={(e) => degistir(setAranan)(e.target.value)}
            placeholder="Proje adı, açıklama veya beceri..."
          />

          <button
            type="button"
            className="buton buton-cizgili buton-tam filtre-ac-dugmesi"
            aria-expanded={filtrelerAcik}
            aria-controls="filtre-ayrintilari"
            onClick={() => setFiltrelerAcik(!filtrelerAcik)}
          >
            {filtrelerAcik ? "Filtreleri gizle" : "Beceri ve durum filtreleri"}
            {seciliFiltre > 0 && ` (${seciliFiltre} seçili)`}
          </button>

          <div
            id="filtre-ayrintilari"
            className={`filtre-ayrintilari${filtrelerAcik ? " acik" : ""}`}
          >
            <fieldset>
              <legend>Beceriler</legend>
              {tumBeceriler.map((ad) => (
                <label key={ad}>
                  <input
                    type="checkbox"
                    checked={beceriler.includes(ad)}
                    onChange={(e) => beceriDegistir(ad, e.target.checked)}
                  />{" "}
                  {ad}
                </label>
              ))}
            </fieldset>

            <fieldset>
              <legend>Durum</legend>
              {durumSecenekleri.map(([deger, yazi]) => (
                <label key={deger}>
                  <input
                    type="radio"
                    name="durum"
                    checked={durum === deger}
                    onChange={() => degistir(setDurum)(deger)}
                  />{" "}
                  {yazi}
                </label>
              ))}
            </fieldset>

            <label className="tek-secim">
              <input
                type="checkbox"
                checked={sadeceBosYer}
                onChange={(e) => degistir(setSadeceBosYer)(e.target.checked)}
              />{" "}
              Sadece boş yeri olanlar
            </label>

            <button type="button" className="buton buton-cizgili buton-tam" onClick={temizle}>
              Filtreleri Temizle
            </button>
          </div>
        </aside>

        <section aria-labelledby="sonuc-sayisi">
          <div className="liste-ust">
            <span id="sonuc-sayisi" aria-live="polite">
              {aktifSorgu.isSuccess && `${toplamSayi} proje bulundu`}
            </span>
            <select
              aria-label="Sıralama"
              value={siralama}
              onChange={(e) => degistir(setSiralama)(e.target.value)}
            >
              <option value="yeni">En yeni</option>
              <option value="bos-yer">Boş yeri en çok olan</option>
              <option value="ad">Ada göre (A–Z)</option>
            </select>
          </div>

          {aktifSorgu.isPending && <Yukleniyor />}
          {aktifSorgu.isError && <HataMesaji hata={aktifSorgu.error} />}
          {aktifSorgu.isSuccess && gosterilen.length === 0 && (
            <BosDurum>
              Aradığın kriterlere uygun proje bulunamadı. Filtreleri değiştirmeyi dene.
            </BosDurum>
          )}

          <div className="izgara">
            {gosterilen.map((p) => (
              <ProjeKarti key={p.id} proje={p} />
            ))}
          </div>

          {sayfaSayisi > 1 && (
            <nav className="sayfalama" aria-label="Sayfalar">
              <button
                type="button"
                aria-label="Önceki sayfa"
                disabled={gecerliSayfa <= 1}
                onClick={() => setSayfa((s) => Math.max(1, s - 1))}
              >
                ‹
              </button>
              {sayfalar.map((oge, idx) =>
                oge === "…" ? (
                  <span key={`kisaltma-${idx}`} className="sayfalama-kisaltma" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={oge}
                    type="button"
                    className={oge === gecerliSayfa ? "aktif" : undefined}
                    aria-current={oge === gecerliSayfa ? "page" : undefined}
                    onClick={() => setSayfa(oge)}
                  >
                    {oge}
                  </button>
                ),
              )}
              <button
                type="button"
                aria-label="Sonraki sayfa"
                disabled={gecerliSayfa >= sayfaSayisi}
                onClick={() => setSayfa((s) => Math.min(sayfaSayisi, s + 1))}
              >
                ›
              </button>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
