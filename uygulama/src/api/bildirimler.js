import { supabase, sonuc } from "../lib/supabase";

export const BILDIRIM_SAYFA_BOYUTU = 50;

export async function bildirimleriGetir({
  oncekiTarih = null,
  limit = BILDIRIM_SAYFA_BOYUTU,
} = {}) {
  let sorgu = supabase
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit + 1);

  if (oncekiTarih) {
    sorgu = sorgu.lt("created_at", oncekiTarih);
  }

  const satirlar = sonuc(await sorgu);
  const dahaFazla = satirlar.length > limit;
  const parca = dahaFazla ? satirlar.slice(0, limit) : satirlar;
  return {
    bildirimler: parca.map((s) => ({
      id: s.id,
      tur: s.type,
      veri: s.payload,
      okundu: Boolean(s.read_at),
      tarih: s.created_at,
    })),
    dahaFazla,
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
