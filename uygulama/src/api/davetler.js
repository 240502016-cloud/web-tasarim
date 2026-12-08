import { supabase, sonuc } from "../lib/supabase";

// Proje lideri: projesine uygun bir öğrenciyi başvurmaya davet eder (öğrenciye bildirim gider)
export async function davetEt(projeId, ogrenciId) {
  sonuc(await supabase.rpc("invite_to_project", { p_project: projeId, p_student: ogrenciId }));
}

// Proje liderine: bu projeye davet edilmiş öğrencilerin kimlikleri
export async function projeDavetleri(projeId) {
  const satirlar = sonuc(
    await supabase.from("project_invites").select("student_id").eq("project_id", projeId),
  );
  return satirlar.map((s) => s.student_id);
}

// Öğrenciye: bu projeye davet edildi mi?
export async function davetEdildimMi(projeId, ogrenciId) {
  const satirlar = sonuc(
    await supabase
      .from("project_invites")
      .select("project_id")
      .eq("project_id", projeId)
      .eq("student_id", ogrenciId),
  );
  return satirlar.length > 0;
}
