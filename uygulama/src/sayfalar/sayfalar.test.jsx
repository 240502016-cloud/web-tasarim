// Giriş gerektiren sayfaların, veritabanından gelen gerçek biçimdeki veriyle
// hatasız çizildiğini ve role göre doğru bölümleri gösterdiğini test eder.
import { beforeAll, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KIMLIK, girisYapmisOl, sahteSupabase } from "../test/sahteSupabase";
import { OturumSaglayici } from "../baglam/OturumBaglami";
import App from "../App";

vi.mock("../lib/supabase", () => ({
  supabase: sahteSupabase,
  hataMetni: (h) => h?.message ?? String(h),
  sonuc: ({ data, error }) => {
    if (error) throw error;
    return data;
  },
}));

beforeAll(() => {
  // Grafik kütüphanesi (yönetim paneli) jsdom'da olmayan ResizeObserver'ı kullanır
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

function ciz(adres, kullaniciId) {
  girisYapmisOl(kullaniciId);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[adres]}>
        <OturumSaglayici>
          <App />
        </OturumSaglayici>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("öğrenci", () => {
  test("Panelim: önerilen projeler puanıyla, projeleri ve başvuruları", async () => {
    ciz("/panelim", KIMLIK.ayse);
    expect(
      await screen.findByRole("heading", { name: "Merhaba, Ayşe Yılmaz" }, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(await screen.findByText("%75 uygun")).toBeInTheDocument();
    expect(screen.getByText("2 gerekli beceriden 1 tanesine sahipsin")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Başvurularım" })).toBeInTheDocument();
    expect(await screen.findByText("Rolün: Lider")).toBeInTheDocument();
  });

  test("başvurduğu projede başvuru durumu ve geri çekme görünür, lider araçları görünmez", async () => {
    // Örnek veride Can bu projeye zaten başvurmuş (beklemede)
    ciz(`/projeler/${KIMLIK.proje}`, KIMLIK.can);
    expect(
      await screen.findByRole("heading", { name: "Kütüphane Doluluk Takibi" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Başvurun" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Başvuruyu Geri Çek" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Proje Yönetimi" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Başvurular \(/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Takım Sohbeti" })).not.toBeInTheDocument();
  });

  test("başvurmadığı açık projede başvuru formu görünür", async () => {
    ciz(`/projeler/${KIMLIK.proje}`, KIMLIK.mehmet);
    expect(await screen.findByRole("heading", { name: "Projeye Başvur" })).toBeInTheDocument();
    expect(screen.getByLabelText("Neden bu projede yer almak istiyorsun?")).toBeInTheDocument();
    // Üstteki Başvur düğmesi forma götürür; lider davet ettiği için bilgi kutusu görünür
    expect(screen.getByRole("button", { name: "Başvur" })).toBeInTheDocument();
    expect(await screen.findByText(/Proje lideri seni bu projeye davet etti/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bağlantıyı Kopyala" })).toBeInTheDocument();
  });

  test("ziyaretçi proje sayfasında Başvur'a basınca girişe yönlendirilir", async () => {
    ciz(`/projeler/${KIMLIK.proje}`, null);
    expect(await screen.findByRole("link", { name: "Başvur" })).toHaveAttribute("href", "/giris");
  });

  test("Panelim: güvenlik sorusu olmayan hesaba uyarı gösterilir", async () => {
    const asil = sahteSupabase.rpc;
    const casus = vi
      .spyOn(sahteSupabase, "rpc")
      .mockImplementation((ad) =>
        ad === "guvenlik_sorum" ? Promise.resolve({ data: null, error: null }) : asil(ad),
      );
    ciz("/panelim", KIMLIK.ayse);
    expect(
      await screen.findByRole("link", { name: "Profilinden güvenlik sorusu ekle" }),
    ).toHaveAttribute("href", "/profil");
    casus.mockRestore();
  });

  test("sekmeye geri dönünce yarım kalan form silinmez", async () => {
    ciz("/profil", KIMLIK.ayse);
    const alan = await screen.findByLabelText("Ad Soyad");
    fireEvent.change(alan, { target: { value: "Ayşe Yarım" } });
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.getByLabelText("Ad Soyad")).toHaveValue("Ayşe Yarım");
  });

  test("Projeler: arama beceri adlarında da çalışır, özel karakterler hata vermez", async () => {
    ciz("/projeler", null);
    expect(await screen.findByText("1 proje bulundu")).toBeInTheDocument();
    const kutu = screen.getByRole("searchbox");
    fireEvent.change(kutu, { target: { value: "javascript" } });
    expect(await screen.findByText("1 proje bulundu")).toBeInTheDocument();
    fireEvent.change(kutu, { target: { value: 'C++ ("x")' } });
    expect(await screen.findByText("0 proje bulundu")).toBeInTheDocument();
  });

  test("Profilim: bilgiler ve beceriler", async () => {
    ciz("/profil", KIMLIK.ayse);
    expect(await screen.findByRole("heading", { name: "Profilim" })).toBeInTheDocument();
    expect(screen.getByLabelText("Ad Soyad")).toHaveValue("Ayşe Yılmaz");
    expect(await screen.findByLabelText("JavaScript seviyesi")).toHaveValue("4");
    expect(await screen.findByText("Doğduğun şehir neresi?")).toBeInTheDocument();
  });
});

describe("proje lideri", () => {
  test("başvurular, mentör önerileri, görüşmeler ve takım sohbeti", async () => {
    ciz(`/projeler/${KIMLIK.proje}`, KIMLIK.ayse);
    expect(
      await screen.findByRole("heading", { name: "Başvurular (1 bekleyen)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Veritabanı tarafında destek olabilirim.")).toBeInTheDocument();
    expect(screen.getByText("Gerekli becerilerden 1 / 2 tanesine sahip")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Projene Uygun Mentörler" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("%65 uygun")).toBeInTheDocument();
    // Önerilen öğrencilerden davet edilmemiş olan davet edilebilir
    expect(
      await screen.findByRole("button", { name: "Elif Demir adlı öğrenciyi davet et" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Davet edildi")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Başvur" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Proje Yönetimi" })).toBeInTheDocument();
    expect(await screen.findByText("Merhaba ekip!")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Görüşmeye katıl" })).toHaveAttribute(
      "href",
      "https://meet.google.com/abc",
    );
  });

  test("mentör profilinden talep formu", async () => {
    ciz(`/mentorler/${KIMLIK.deniz}`, KIMLIK.ayse);
    expect(await screen.findByRole("heading", { name: "Deniz Şahin" })).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "Mentörlük Talebi Gönder" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Kütüphane Doluluk Takibi" })).toBeInTheDocument();
  });

  test("bildirimler", async () => {
    ciz("/bildirimler", KIMLIK.ayse);
    expect(
      await screen.findByText('Can Arslan, "Kütüphane Doluluk Takibi" projesine başvurdu.'),
    ).toBeInTheDocument();
    expect(screen.getByText("1 okunmamış bildirimin var.")).toBeInTheDocument();
  });
});

describe("yönetici", () => {
  test("yönetim paneli istatistikleri", async () => {
    ciz("/yonetim", KIMLIK.yonetici);
    expect(await screen.findByRole("heading", { name: "Yönetim Paneli" })).toBeInTheDocument();
    expect(await screen.findByText("Onaylı mentör")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Mentör Onayları" })).toBeInTheDocument();
  });

  test("öğrenci yönetim paneline giremez", async () => {
    ciz("/yonetim", KIMLIK.can);
    expect(await screen.findByRole("heading", { name: /Doğru proje/ })).toBeInTheDocument();
  });
});

describe("şifremi unuttum", () => {
  test("hesap varlığı sızdırılmaz; yanlış bilgide nötr uyarı gösterilir (H-01)", async () => {
    ciz("/sifremi-unuttum", null);
    fireEvent.change(await screen.findByLabelText("KOSTÜ e-postası"), {
      target: { value: "240502016@kocaelisaglik.edu.tr" },
    });
    fireEvent.change(screen.getByLabelText("Güvenlik sorusu"), {
      target: { value: "İlk evcil hayvanının adı ne?" },
    });
    fireEvent.change(screen.getByLabelText("Cevabın"), { target: { value: "Pamuk" } });
    fireEvent.change(screen.getByLabelText("Yeni şifre"), { target: { value: "YeniSifre9" } });
    fireEvent.change(screen.getByLabelText("Yeni şifre (tekrar)"), {
      target: { value: "YeniSifre9" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Şifreyi Değiştir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "E-posta adresi, güvenlik sorusu veya cevap doğrulanamadı",
    );
  });
});
