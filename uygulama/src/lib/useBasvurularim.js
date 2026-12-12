import { useQuery } from "@tanstack/react-query";
import { benimBasvurularim } from "../api/basvurular";
import { useOturum } from "../baglam/OturumBaglami";
import { ogrenciGibiMi } from "./basvuru";

// Öğrencinin projelere göre son başvuru durumu: { [projeId]: "pending" | "accepted" | ... }
// Aynı sorgu anahtarı başvuru kutusuyla paylaşılır; kartlar için tek istek atılır.
export function useBasvurularim() {
  const { profil, kullanici } = useOturum();
  const ogrenci = ogrenciGibiMi(profil, kullanici?.email);
  const sorgu = useQuery({
    queryKey: ["basvurularim", profil?.id],
    queryFn: () => benimBasvurularim(profil.id),
    enabled: ogrenci,
  });
  const durumlar = {};
  for (const b of sorgu.data ?? []) {
    if (b.proje && !(b.proje.id in durumlar)) durumlar[b.proje.id] = b.durum;
  }
  return durumlar;
}
