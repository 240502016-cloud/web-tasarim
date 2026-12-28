import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { supabase, hataMetni } from "../lib/supabase";
import { profilGetir } from "../api/profiller";

const OturumBaglami = createContext(null);

// Giriş yapmış kullanıcıyı ve profilini tüm uygulamaya sağlar
export function OturumSaglayici({ children }) {
  const queryClient = useQueryClient();
  const [oturum, setOturum] = useState(undefined); // undefined: henüz bilinmiyor
  const [profil, setProfil] = useState(null);
  const [profilYukleniyor, setProfilYukleniyor] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setOturum(data.session));
    const { data } = supabase.auth.onAuthStateChange((_olay, yeniOturum) => {
      setOturum(yeniOturum);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const kullaniciId = oturum?.user?.id;

  // sessiz: yükleniyor durumuna geçmeden yeniler; açık sayfa ve yarım kalan formlar kaybolmaz
  const profilYenile = useCallback(
    async ({ sessiz = false } = {}) => {
      if (!kullaniciId) {
        setProfil(null);
        setProfilYukleniyor(false);
        return;
      }
      if (!sessiz) setProfilYukleniyor(true);
      try {
        const p = await profilGetir(kullaniciId);
        if (p?.askida) {
          toast.error("Hesabın yönetici tarafından askıya alındı.");
          await supabase.auth.signOut();
          setProfil(null);
        } else {
          setProfil(p);
        }
      } catch (e) {
        if (!sessiz) toast.error(e.message);
      } finally {
        setProfilYukleniyor(false);
      }
    },
    [kullaniciId],
  );

  const oturumHazir = oturum !== undefined;

  useEffect(() => {
    if (!oturumHazir) return;
    profilYenile();
    // Kullanıcı değişince önbellekteki kişiye özel veriler yeniden yüklensin
    queryClient.invalidateQueries();
  }, [oturumHazir, profilYenile, queryClient]);

  // H-08: Kullanıcı askıya alındığında aktif oturum anında sonlandırılsın (Realtime + sekme odağı)
  useEffect(() => {
    if (!kullaniciId) return;
    const kanal = supabase
      .channel(`profil-aski-${kullaniciId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${kullaniciId}`,
        },
        async (olay) => {
          if (olay.new?.is_suspended) {
            toast.error("Hesabın yönetici tarafından askıya alındı.");
            await supabase.auth.signOut();
            setProfil(null);
            queryClient.clear();
          }
        },
      )
      .subscribe();

    const kontrolEt = () => {
      if (document.visibilityState === "visible") profilYenile({ sessiz: true });
    };
    window.addEventListener("focus", kontrolEt);
    document.addEventListener("visibilitychange", kontrolEt);
    return () => {
      supabase.removeChannel(kanal);
      window.removeEventListener("focus", kontrolEt);
      document.removeEventListener("visibilitychange", kontrolEt);
    };
  }, [kullaniciId, profilYenile, queryClient]);

  async function girisYap(eposta, sifre) {
    const { error } = await supabase.auth.signInWithPassword({ email: eposta, password: sifre });
    if (error) throw new Error(hataMetni(error));
  }

  // Dönen değer true ise oturum açıldı, false ise e-posta doğrulaması bekleniyor.
  // Güvenlik sorusu handle_new_user tetikleyicisiyle aynı işlemde (atomik) kaydedilir (H-03).
  async function kayitOl(veri) {
    const ortak = {
      full_name: veri.adSoyad,
      security_question: veri.guvenlikSorusu,
      security_answer: veri.guvenlikCevabi,
    };
    const { data, error } = await supabase.auth.signUp({
      email: veri.eposta,
      password: veri.sifre,
      options: {
        emailRedirectTo: `${window.location.origin}/giris`,
        data:
          veri.rol === "student"
            ? {
                ...ortak,
                role: "student",
                department: veri.bolum,
                class_year: veri.sinif,
              }
            : {
                ...ortak,
                role: "mentor",
                title: veri.unvan,
                expertise: veri.uzmanlik,
                experience_years: veri.deneyimYili,
                mentor_capacity: veri.kapasite,
              },
      },
    });
    if (error) throw new Error(hataMetni(error));
    return Boolean(data.session);
  }

  async function cikisYap() {
    await supabase.auth.signOut();
    queryClient.clear();
  }

  const deger = {
    oturum,
    kullanici: oturum?.user ?? null,
    profil,
    yukleniyor: oturum === undefined || (Boolean(kullaniciId) && profilYukleniyor),
    girisYap,
    kayitOl,
    cikisYap,
    profilYenile,
  };

  return <OturumBaglami.Provider value={deger}>{children}</OturumBaglami.Provider>;
}

export function useOturum() {
  const baglam = useContext(OturumBaglami);
  if (!baglam) throw new Error("useOturum, OturumSaglayici içinde kullanılmalı.");
  return baglam;
}
