import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, isToday } from "date-fns";
import { tr } from "date-fns/locale";
import toast from "react-hot-toast";
import { mesajGonder, mesajiDonustur, mesajlariDinle, mesajlariGetir } from "../../api/mesajlar";
import { Yukleniyor } from "../Durumlar";
import SikayetDugmesi from "../SikayetDugmesi";

// Proje ekibinin (üyeler + mentör) anlık mesajlaştığı alan (FR-25)
export default function TakimSohbeti({ proje, profil }) {
  const queryClient = useQueryClient();
  const anahtar = ["mesajlar", proje.id];
  const sorgu = useQuery({ queryKey: anahtar, queryFn: () => mesajlariGetir(proje.id) });
  const [eskiMesajlar, setEskiMesajlar] = useState([]);
  const [ekDahaFazla, setEkDahaFazla] = useState(null);
  const [eskiYukleniyor, setEskiYukleniyor] = useState(false);
  const [metin, setMetin] = useState("");
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const listeRef = useRef(null);

  const guncelMesajlar = sorgu.data?.mesajlar ?? [];
  const dahaFazla = ekDahaFazla ?? sorgu.data?.dahaFazla ?? false;

  // Eski + güncel mesajları tekrar etmeden birleştir
  const tumMesajlar = (() => {
    const gorulen = new Set();
    const birlesik = [];
    for (const m of [...eskiMesajlar, ...guncelMesajlar]) {
      if (!gorulen.has(m.id)) {
        gorulen.add(m.id);
        birlesik.push(m);
      }
    }
    return birlesik;
  })();

  // Yeni mesajlar Supabase Realtime ile anında gelir
  useEffect(() => {
    return mesajlariDinle(proje.id, (satir) => {
      queryClient.setQueryData(["mesajlar", proje.id], (eski) => {
        const mevcut = eski?.mesajlar ?? [];
        if (mevcut.some((m) => m.id === satir.id)) return eski;
        return {
          mesajlar: [...mevcut, mesajiDonustur(satir)],
          dahaFazla: eski?.dahaFazla ?? false,
        };
      });
    });
  }, [proje.id, queryClient]);

  // Yeni mesajda en alta kaydır (eski mesaj yüklenirken en alta atlama)
  useEffect(() => {
    if (listeRef.current) listeRef.current.scrollTop = listeRef.current.scrollHeight;
  }, [guncelMesajlar.length]);

  // Realtime ile gelen mesajda gönderenin adı yok; ekip listesinden bulunur
  const adlar = new Map(proje.uyeler.map((u) => [u.id, u.adSoyad]));
  if (proje.mentor) adlar.set(proje.mentor.id, `${proje.mentor.adSoyad} (mentör)`);

  async function dahaEskiYukle() {
    const enEski = tumMesajlar[0]?.tarih;
    if (!enEski) return;
    setEskiYukleniyor(true);
    try {
      const sonuc = await mesajlariGetir(proje.id, { oncekiTarih: enEski });
      setEskiMesajlar((onceki) => [...sonuc.mesajlar, ...onceki]);
      setEkDahaFazla(sonuc.dahaFazla);
    } catch (hata) {
      toast.error(hata.message);
    } finally {
      setEskiYukleniyor(false);
    }
  }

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
        {dahaFazla && (
          <button
            type="button"
            className="buton buton-kucuk buton-cizgili"
            disabled={eskiYukleniyor}
            onClick={dahaEskiYukle}
          >
            {eskiYukleniyor ? "Yükleniyor..." : "Daha eski mesajları yükle"}
          </button>
        )}
        {sorgu.isSuccess && tumMesajlar.length === 0 && (
          <p className="soluk">Henüz mesaj yok. İlk mesajı sen yaz!</p>
        )}
        {tumMesajlar.map((m) => {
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
