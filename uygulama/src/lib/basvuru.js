import { ogrenciNumarasi } from "./dogrulama";

// Projelere öğrenci olarak başvurabilen hesap: öğrenciler ve öğrenci numaralı e-postası olan
// yöneticiler (veritabanındaki can_apply_as_student ile aynı kural)
export function ogrenciGibiMi(profil, eposta) {
  if (profil?.rol === "student") return true;
  return profil?.rol === "admin" && Boolean(ogrenciNumarasi(eposta ?? ""));
}

// Projeye "Başvur" düğmesi kimlere gösterilir: başvuruya açık, takımı dolmamış projede
// ziyaretçiye (girişe yönlendirilir) ve takımda olmayan öğrenciye.
export function basvurulabilirMi(proje, profil, eposta) {
  if (proje.durum !== "open" || proje.uyeSayisi >= proje.takimBuyuklugu) return false;
  if (!profil) return true;
  if (!ogrenciGibiMi(profil, eposta) || profil.id === proje.sahipId) return false;
  return !proje.uyeler.some((u) => u.id === profil.id);
}

// Proje sayfasındaki başvuru formuna kaydırır ve mesaj alanına odaklanır
export function basvuruFormunaGit() {
  const alan = document.getElementById("basvur");
  if (!alan) return;
  alan.scrollIntoView?.({ behavior: "smooth", block: "start" });
  alan.querySelector("textarea")?.focus({ preventScroll: true });
}
