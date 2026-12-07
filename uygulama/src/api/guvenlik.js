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

// Şifremi unuttum: e-postaya ait soru (hesap ya da soru yoksa null)
export async function soruGetir(eposta) {
  return sonuc(await supabase.rpc("guvenlik_sorusu_getir", { p_eposta: eposta.trim() }));
}

// Dönen durum: tamam | hatali (kalan) | kilitli (dakika) | yok
export async function soruylaSifirla(eposta, cevap, yeniSifre) {
  return sonuc(
    await supabase.rpc("sifreyi_soruyla_sifirla", {
      p_eposta: eposta.trim(),
      p_cevap: cevap,
      p_yeni_sifre: yeniSifre,
    }),
  );
}
