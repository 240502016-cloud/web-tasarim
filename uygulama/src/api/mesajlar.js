import { supabase, sonuc } from "../lib/supabase";

export function mesajiDonustur(satir) {
  return {
    id: satir.id,
    gonderenId: satir.sender_id,
    gonderen: satir.sender?.full_name ?? null,
    icerik: satir.content,
    tarih: satir.created_at,
  };
}

export const MESAJ_SAYFA_BOYUTU = 100;

// Son `limit` mesaj, eskiden yeniye. Daha eskiler limit büyütülerek istenir (H-16); böylece
// yeni mesaj gelince ya da liste yenilenince arada eksik mesaj kalmaz.
export async function mesajlariGetir(projeId, limit = MESAJ_SAYFA_BOYUTU) {
  const satirlar = sonuc(
    await supabase
      .from("messages")
      .select(
        "id, sender_id, content, created_at, sender:profiles!messages_sender_id_fkey(full_name)",
      )
      .eq("project_id", projeId)
      .order("created_at", { ascending: false })
      .limit(limit + 1),
  );
  return {
    mesajlar: satirlar.slice(0, limit).map(mesajiDonustur).reverse(),
    dahaFazla: satirlar.length > limit,
  };
}

export async function mesajGonder(projeId, gonderenId, icerik) {
  sonuc(
    await supabase
      .from("messages")
      .insert({ project_id: projeId, sender_id: gonderenId, content: icerik.trim() }),
  );
}

// Projeye yeni mesaj geldiğinde geriCagir çalışır. Dönen fonksiyon aboneliği kapatır.
export function mesajlariDinle(projeId, geriCagir) {
  const kanal = supabase
    .channel(`mesajlar-${projeId}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages", filter: `project_id=eq.${projeId}` },
      (olay) => geriCagir(olay.new),
    )
    .subscribe();
  return () => supabase.removeChannel(kanal);
}
