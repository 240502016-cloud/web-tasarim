import { kucukHarf } from "./metin";

// 6. haftadaki filtreleme mantığı (hafta-06/app.js) React'e taşındı
// H-19: İptal edilen projeler başkalarına gizli kalır, ancak sahibi kendi iptal ettiği projeyi görür
export function projeleriFiltrele(
  projeler,
  { aranan, beceriler, durum, sadeceBosYer, siralama, kullaniciId = null },
) {
  const metin = kucukHarf(aranan.trim());

  const sonuc = projeler.filter((p) => {
    if (p.durum === "cancelled" && (!kullaniciId || p.sahipId !== kullaniciId)) return false;
    const metinUyuyor =
      !metin ||
      kucukHarf(p.baslik).includes(metin) ||
      kucukHarf(p.aciklama).includes(metin) ||
      p.beceriler.some((b) => kucukHarf(b.ad).includes(metin));
    const beceriUyuyor =
      beceriler.length === 0 || p.beceriler.some((b) => beceriler.includes(b.ad));
    const durumUyuyor = durum === "tumu" || p.durum === durum;
    const bosYerUyuyor = !sadeceBosYer || p.uyeSayisi < p.takimBuyuklugu;
    return metinUyuyor && beceriUyuyor && durumUyuyor && bosYerUyuyor;
  });

  if (siralama === "bos-yer") {
    sonuc.sort((a, b) => b.takimBuyuklugu - b.uyeSayisi - (a.takimBuyuklugu - a.uyeSayisi));
  } else if (siralama === "ad") {
    sonuc.sort((a, b) => a.baslik.localeCompare(b.baslik, "tr"));
  } else {
    sonuc.sort((a, b) => b.olusturulma.localeCompare(a.olusturulma));
  }
  return sonuc;
}

// H-15: Çok sayıda sayfada kısaltmalı sayfa dizisi üretir (ör. [1, "…", 4, 5, 6, "…", 12])
export function sayfaAraligi(mevcut, toplam) {
  if (toplam <= 7) {
    return Array.from({ length: toplam }, (_, i) => i + 1);
  }
  const sayfalar = new Set([1, toplam, mevcut - 1, mevcut, mevcut + 1]);
  if (mevcut <= 3) {
    sayfalar.add(2);
    sayfalar.add(3);
    sayfalar.add(4);
  }
  if (mevcut >= toplam - 2) {
    sayfalar.add(toplam - 1);
    sayfalar.add(toplam - 2);
    sayfalar.add(toplam - 3);
  }
  const sirali = [...sayfalar].filter((n) => n >= 1 && n <= toplam).sort((a, b) => a - b);
  const sonuc = [];
  for (let i = 0; i < sirali.length; i++) {
    if (i > 0 && sirali[i] - sirali[i - 1] > 1) {
      sonuc.push("…");
    }
    sonuc.push(sirali[i]);
  }
  return sonuc;
}
