"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/utils/supabase/client";
import { ensureUserProfile } from "@/utils/supabase/auth";
import type { ProfileRole } from "@/utils/supabase/config";

type Viewer = {
  id: string;
  name: string;
  role: ProfileRole;
  avatar: string | null;
  isAdmin: boolean;
};

// undefined means the initial session is still being restored.
const ViewerContext = createContext<Viewer | null | undefined>(undefined);

export function useViewer() {
  return useContext(ViewerContext);
}

export function ViewerProvider({ children }: { children: ReactNode }) {
  const [viewer, setViewer] = useState<Viewer | null>();

  useEffect(() => {
    const supabase = createClient();
    let currentId: string | null = null;
    let revision = 0;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const user = session?.user;
      if (user && currentId === user.id && event !== "USER_UPDATED") return;
      currentId = user?.id ?? null;
      const request = ++revision;
      if (!user) {
        setViewer(null);
        return;
      }

      setViewer(undefined);
      // Defer requests until Supabase releases the auth callback lock.
      setTimeout(async () => {
        if (request !== revision) return;
        // This optional menu lookup must not queue a Server Action during navigation.
        const admin = fetch("/api/viewer/admin", { cache: "no-store" })
          .then(async (response) => response.ok ? (await response.json()).adminId : null)
          .catch(() => null);
        // Preserve the homepage's profile initialization. Other pages handle their own setup.
        const data = window.location.pathname === "/"
          ? (await ensureUserProfile(supabase, user)).profile
          : (await supabase.from("profiles")
              .select("role, display_name, avatar_url")
              .eq("user_id", user.id)
              .maybeSingle()).data;
        if (request !== revision) return;
        setViewer({
          id: user.id,
          name: data?.display_name?.trim() || user.email?.split("@")[0] || "我的账户",
          role: data?.role ?? "listener",
          avatar: data?.avatar_url || null,
          isAdmin: false,
        });
        if ((await admin) === user.id && request === revision) {
          setViewer((previous) => previous && { ...previous, isAdmin: true });
        }
      }, 0);
    });

    const artistEnabled = () => setViewer(value => value && { ...value, role: "artist" });
    window.addEventListener("musicseule:artist-enabled", artistEnabled);
    return () => {
      window.removeEventListener("musicseule:artist-enabled", artistEnabled);
      revision++;
      subscription.unsubscribe();
    };
  }, []);

  return <ViewerContext.Provider value={viewer}>{children}</ViewerContext.Provider>;
}
