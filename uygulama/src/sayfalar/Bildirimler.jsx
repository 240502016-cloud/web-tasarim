import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { tr } from "date-fns/locale";
import toast from "react-hot-toast";
import { bildirimleriGetir, okunduYap, tumunuOkunduYap } from "../api/bildirimler";
import { bildirimBaglantisi, bildirimMetni } from "../lib/bildirimMetni";
import { useIslem } from "../lib/useIslem";
import { BosDurum, HataMesaji, Yukleniyor } from "../bilesenler/Durumlar";

export default function Bildirimler() {
  const { calistir, calisiyor } = useIslem();
  const queryClient = useQueryClient();
  const sorgu = useQuery({ queryKey: ["bildirimler"], queryFn: () => bildirimleriGetir() });
  const [eskiBildirimler, setEskiBildirimler] = useState([]);
  const [ekDahaFazla, setEkDahaFazla] = useState(null);
  const [eskiYukleniyor, setEskiYukleniyor] = useState(false);

  const ilkSayfa = sorgu.data?.bildirimler ?? [];
  const dahaFazla = ekDahaFazla ?? sorgu.data?.dahaFazla ?? false;

  const tumBildirimler = (() => {
    const gorulen = new Set();
    const birlesik = [];
    for (const b of [...ilkSayfa, ...eskiBildirimler]) {
      if (!gorulen.has(b.id)) {
        gorulen.add(b.id);
        birlesik.push(b);
      }
    }
    return birlesik;
  })();

  const okunmamis = tumBildirimler.filter((b) => !b.okundu).length;

  async function dahaFazlaYukle() {
    const sonTarih = tumBildirimler[tumBildirimler.length - 1]?.tarih;
    if (!sonTarih) return;
    setEskiYukleniyor(true);
    try {
      const sonuc = await bildirimleriGetir({ oncekiTarih: sonTarih });
      setEskiBildirimler((onceki) => [...onceki, ...sonuc.bildirimler]);
      setEkDahaFazla(sonuc.dahaFazla);
    } catch (hata) {
      toast.error(hata.message);
    } finally {
      setEskiYukleniyor(false);
    }
  }

  return (
    <div className="kapsayici dar-sayfa">
      <div className="sayfa-baslik baslik-satiri">
        <div>
          <h1>Bildirimler</h1>
          <p>
            {okunmamis ? `${okunmamis} okunmamış bildirimin var.` : "Tüm bildirimlerini okudun."}
          </p>
        </div>
        {okunmamis > 0 && (
          <button
            type="button"
            className="buton buton-cizgili"
            disabled={calisiyor}
            onClick={() => calistir(tumunuOkunduYap)}
          >
            Tümünü okundu yap
          </button>
        )}
      </div>

      {sorgu.isPending && <Yukleniyor />}
      {sorgu.isError && <HataMesaji hata={sorgu.error} />}
      {sorgu.isSuccess && tumBildirimler.length === 0 && <BosDurum>Henüz bildirimin yok.</BosDurum>}

      <ul className="bildirim-listesi">
        {tumBildirimler.map((b) => (
          <li key={b.id} className={b.okundu ? undefined : "okunmamis"}>
            <Link
              to={bildirimBaglantisi(b.tur, b.veri)}
              onClick={() =>
                !b.okundu && okunduYap(b.id).then(() => queryClient.invalidateQueries())
              }
            >
              {!b.okundu && <span className="ekran-okuyucu">Okunmamış: </span>}
              {bildirimMetni(b.tur, b.veri)}
            </Link>
            <time dateTime={b.tarih} className="soluk">
              {formatDistanceToNow(new Date(b.tarih), { addSuffix: true, locale: tr })}
            </time>
          </li>
        ))}
      </ul>

      {dahaFazla && (
        <div className="ust-bosluk">
          <button
            type="button"
            className="buton buton-cizgili buton-tam"
            disabled={eskiYukleniyor}
            onClick={dahaFazlaYukle}
          >
            {eskiYukleniyor ? "Yükleniyor..." : "Daha fazla bildirim yükle"}
          </button>
        </div>
      )}
    </div>
  );
}
