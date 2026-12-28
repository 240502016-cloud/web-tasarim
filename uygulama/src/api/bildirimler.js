import { supabase, sonuc } from "../lib/supabase";

export const BILDIRIM_SAYFA_BOYUTU = 50;

// Son `limit` bildirim; daha eskiler limit büyütülerek istenir (H-17), böylece
// "okundu" işaretlemesi ekrandaki bütün bildirimlere yansır.
export async function bildirimleriGetir(limit = BILDIRIM_SAYFA_BOYUTU) {
  const satirlar = sonuc(
    await supabase
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit + 1),
  );
  return {
    bildirimler: satirlar.slice(0, limit).map((s) => ({
      id: s.id,
      tur: s.type,
      veri: s.payload,
      okundu: Boolean(s.read_at),
      tarih: s.created_at,
    })),
    dahaFazla: satirlar.length > limit,
  };
}

export async function okunmamisSayisi() {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

export async function okunduYap(id) {
  sonuc(
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id),
  );
}

export async function tumunuOkunduYap() {
  sonuc(
    await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .is("read_at", null),
  );
}

// Kullanıcıya yeni bildirim geldiğinde geriCagir çalışır (RLS yalnızca kendi bildirimlerini iletir)
export function bildirimleriDinle(kullaniciId, geriCagir) {
  const kanal = supabase
    .channel(`bildirimler-${kullaniciId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${kullaniciId}`,
      },
      (olay) => geriCagir(olay.new),
    )
    .subscribe();
  return () => supabase.removeChannel(kanal);
}
