import { supabase, sonuc } from "../lib/supabase";

// Giriş yapan kullanıcının güvenlik sorusu (yoksa null). Cevap hiçbir zaman okunamaz.
export async function sorumuGetir() {
  return sonuc(await supabase.rpc("guvenlik_sorum"));
}

export async function soruAyarla({ guvenlikSorusu, guvenlikCevabi, mevcutSifre }) {
  sonuc(
    await supabase.rpc("guvenlik_sorusu_ayarla", {
      p_soru: guvenlikSorusu,
      p_cevap: guvenlikCevabi,
      p_sifre: mevcutSifre,
    }),
  );
}

// Dönen durum: tamam | hatali. Kilitli hesap da "hatali" döner; hesabın varlığı belli edilmez (H-01)
export async function soruylaSifirla(eposta, guvenlikSorusu, cevap, yeniSifre) {
  return sonuc(
    await supabase.rpc("sifreyi_soruyla_sifirla", {
      p_eposta: eposta.trim(),
      p_soru: guvenlikSorusu,
      p_cevap: cevap,
      p_yeni_sifre: yeniSifre,
    }),
  );
}
