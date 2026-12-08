import { describe, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KIMLIK, girisYapmisOl, sahteSupabase } from "../test/sahteSupabase";
import { OturumSaglayici } from "../baglam/OturumBaglami";
import ProjeKarti from "./ProjeKarti";
import MentorKarti from "./MentorKarti";
import PuanRozeti from "./PuanRozeti";

vi.mock("../lib/supabase", () => ({
  supabase: sahteSupabase,
  hataMetni: (h) => h?.message ?? String(h),
  sonuc: ({ data, error }) => {
    if (error) throw error;
    return data;
  },
}));

// Kart, giriş yapan kişiye göre "Başvur" düğmesi gösterdiği için oturumla çizilir
function kartCiz(p, kullaniciId = null) {
  girisYapmisOl(kullaniciId);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <OturumSaglayici>
          <ProjeKarti proje={p} />
        </OturumSaglayici>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const proje = {
  id: "p1",
  baslik: "Kütüphane Doluluk Takibi",
  aciklama: "Salonların doluluk oranını gösteren web sitesi.",
  durum: "open",
  takimBuyuklugu: 3,
  uyeSayisi: 3,
  sahipId: KIMLIK.ayse,
  uyeler: [],
  beceriler: [
    { id: 1, ad: "HTML / CSS" },
    { id: 2, ad: "JavaScript" },
  ],
};

describe("ProjeKarti", () => {
  test("başlık, durum, beceriler ve detay bağlantısı görünür", async () => {
    kartCiz(proje);
    expect(await screen.findByRole("heading", { name: proje.baslik })).toBeInTheDocument();
    expect(screen.getByText("Açık")).toBeInTheDocument();
    expect(screen.getByText("JavaScript")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /incele/i })).toHaveAttribute("href", "/projeler/p1");
  });

  test("takım doluysa belirtilir ve Başvur düğmesi çıkmaz", async () => {
    kartCiz(proje);
    expect(await screen.findByText(/Takım: 3 \/ 3/)).toHaveTextContent("(dolu)");
    expect(screen.queryByRole("link", { name: "Başvur" })).not.toBeInTheDocument();
  });

  test("ziyaretçi Başvur'a basınca giriş sayfasına gider", async () => {
    kartCiz({ ...proje, uyeSayisi: 1 });
    expect(await screen.findByRole("link", { name: "Başvur" })).toHaveAttribute("href", "/giris");
  });

  test("öğrenci Başvur'a basınca proje sayfasındaki forma gider", async () => {
    kartCiz({ ...proje, id: "p2", uyeSayisi: 1 }, KIMLIK.mehmet);
    expect(await screen.findByRole("link", { name: "Başvur" })).toHaveAttribute(
      "href",
      "/projeler/p2#basvur",
    );
  });

  test("bekleyen başvurusu olan öğrenciye Başvuruldu gösterilir", async () => {
    kartCiz({ ...proje, id: KIMLIK.proje, uyeSayisi: 1 }, KIMLIK.can);
    expect(await screen.findByRole("link", { name: "Başvuruldu" })).toBeInTheDocument();
  });

  test("lider kendi projesinde Başvur görmez", async () => {
    kartCiz({ ...proje, uyeSayisi: 1 }, KIMLIK.ayse);
    expect(await screen.findByRole("heading", { name: proje.baslik })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Başvur" })).not.toBeInTheDocument();
  });
});

describe("MentorKarti", () => {
  test("kapasitesi dolu mentör işaretlenir", () => {
    const mentor = {
      id: "m1",
      adSoyad: "Deniz Kaya",
      unvan: "Yazılım Mühendisi",
      uzmanlik: "Web Geliştirme",
      deneyimYili: 6,
      kapasite: 2,
      aktifProje: 2,
      beceriler: [],
    };
    render(<MentorKarti mentor={mentor} />, { wrapper: MemoryRouter });
    expect(screen.getByText("DK")).toBeInTheDocument();
    expect(screen.getByText("Kapasite dolu")).toBeInTheDocument();
  });
});

describe("PuanRozeti", () => {
  test("puanı ve nedenini gösterir", () => {
    render(
      <PuanRozeti
        oneri={{ puan: 75, uyanlar: ["A", "B", "C"], eksikler: ["React"], gerekliSayisi: 4 }}
      />,
    );
    expect(screen.getByText("%75 uygun")).toHaveClass("puan-yuksek");
    expect(screen.getByText("4 gerekli beceriden 3 tanesine sahipsin")).toBeInTheDocument();
    expect(screen.getByText("Eksik: React")).toBeInTheDocument();
  });
});
