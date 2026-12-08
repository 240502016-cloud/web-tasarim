import { useQuery } from "@tanstack/react-query";
import { benimBasvurularim } from "../api/basvurular";
import { useOturum } from "../baglam/OturumBaglami";

// Öğrencinin projelere göre son başvuru durumu: { [projeId]: "pending" | "accepted" | ... }
// Aynı sorgu anahtarı başvuru kutusuyla paylaşılır; kartlar için tek istek atılır.
export function useBasvurularim() {
  const { profil } = useOturum();
  const ogrenci = profil?.rol === "student";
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
