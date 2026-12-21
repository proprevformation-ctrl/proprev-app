"use client";
import { useEffect } from "react";
import { createBrowserClient } from "@supabase/ssr";

/**
 * Les e-mails par défaut de Supabase (invitation) renvoient ici avec #access_token=…
 * On ouvre la session puis on envoie la personne choisir son mot de passe.
 */
export default function LienEmail() {
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const access_token = h.get("access_token");
    const refresh_token = h.get("refresh_token");
    if (!access_token || !refresh_token) return;
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    sb.auth.setSession({ access_token, refresh_token }).then(({ error }) => {
      window.location.replace(error ? "/connexion?erreur=lien" : "/mot-de-passe");
    });
  }, []);
  return null;
}
