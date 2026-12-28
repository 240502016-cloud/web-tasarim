import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, isToday } from "date-fns";
import { tr } from "date-fns/locale";
import toast from "react-hot-toast";
import {
  MESAJ_SAYFA_BOYUTU,
  mesajGonder,
  mesajiDonustur,
  mesajlariDinle,
  mesajlariGetir,
} from "../../api/mesajlar";
import { Yukleniyor } from "../Durumlar";
import SikayetDugmesi from "../SikayetDugmesi";

// Proje ekibinin (üyeler + mentör) anlık mesajlaştığı alan (FR-25)
export default function TakimSohbeti({ proje, profil }) {
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState(MESAJ_SAYFA_BOYUTU);
  const anahtar = ["mesajlar", proje.id];
  const sorgu = useQuery({
    queryKey: [...anahtar, limit],
    queryFn: () => mesajlariGetir(proje.id, limit),
    // Eski mesajlar yüklenirken aynı projenin mevcut mesajları ekranda kalsın
    placeholderData: (onceki, oncekiSorgu) =>
      oncekiSorgu?.queryKey[1] === proje.id ? onceki : undefined,
  });
  const [metin, setMetin] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const listeRef = useRef(null);

  const mesajlar = sorgu.data?.mesajlar ?? [];
  const sonMesajId = mesajlar.at(-1)?.id;

  // Yeni mesajlar Supabase Realtime ile anında gelir
  useEffect(() => {
    return mesajlariDinle(proje.id, (satir) => {
      queryClient.setQueriesData({ queryKey: ["mesajlar", proje.id] }, (eski) =>
        !eski || eski.mesajlar.some((m) => m.id === satir.id)
          ? eski
          : { ...eski, mesajlar: [...eski.mesajlar, mesajiDonustur(satir)] },
      );
    });
  }, [proje.id, queryClient]);

  // Yeni mesajda en alta kaydır (eski mesaj yüklenirken en alta atlama)
  useEffect(() => {
    if (listeRef.current) listeRef.current.scrollTop = listeRef.current.scrollHeight;
  }, [sonMesajId]);

  // Realtime ile gelen mesajda gönderenin adı yok; ekip listesinden bulunur
  const adlar = new Map(proje.uyeler.map((u) => [u.id, u.adSoyad]));
  if (proje.mentor) adlar.set(proje.mentor.id, `${proje.mentor.adSoyad} (mentör)`);

  async function gonder(e) {
    e.preventDefault();
    if (!metin.trim()) return;
    setGonderiliyor(true);
    try {
      await mesajGonder(proje.id, profil.id, metin);
      setMetin("");
      await queryClient.invalidateQueries({ queryKey: anahtar });
    } catch (hata) {
      toast.error(hata.message);
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    <section className="bolum" aria-labelledby="sohbet-baslik">
      <h2 id="sohbet-baslik">Takım Sohbeti</h2>
      <p className="soluk kucuk-yazi">
        Mesajları yalnızca takım üyeleri ve projenin mentörü görebilir.
      </p>

      <div className="sohbet" ref={listeRef} aria-live="polite">
        {sorgu.isPending && <Yukleniyor />}
        {sorgu.data?.dahaFazla && (
          <button
            type="button"
            className="buton buton-kucuk buton-cizgili"
            disabled={sorgu.isPlaceholderData}
            onClick={() => setLimit(limit + MESAJ_SAYFA_BOYUTU)}
          >
            {sorgu.isPlaceholderData ? "Yükleniyor..." : "Daha eski mesajları yükle"}
          </button>
        )}
        {sorgu.isSuccess && mesajlar.length === 0 && (
          <p className="soluk">Henüz mesaj yok. İlk mesajı sen yaz!</p>
        )}
        {mesajlar.map((m) => {
          const benim = m.gonderenId === profil.id;
          const tarih = new Date(m.tarih);
          return (
            <div key={m.id} className={`mesaj${benim ? " benim" : ""}`}>
              {!benim && <strong>{adlar.get(m.gonderenId) ?? m.gonderen ?? "Eski üye"}</strong>}
              <p className="metin-satirlari">{m.icerik}</p>
              <time dateTime={m.tarih}>
                {format(tarih, isToday(tarih) ? "HH:mm" : "d MMM HH:mm", { locale: tr })}
              </time>
              {!benim && <SikayetDugmesi profil={profil} tur="message" hedefId={m.id} />}
            </div>
          );
        })}
      </div>

      <form className="sohbet-formu" onSubmit={gonder}>
        <label htmlFor="mesaj-yaz" className="ekran-okuyucu">
          Mesajın
        </label>
        <textarea
          id="mesaj-yaz"
          rows="2"
          maxLength={2000}
          value={metin}
          placeholder="Ekibine bir mesaj yaz..."
          onChange={(e) => setMetin(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) gonder(e);
          }}
        />
        <button type="submit" className="buton" disabled={gonderiliyor || !metin.trim()}>
          Gönder
        </button>
      </form>
    </section>
  );
}
