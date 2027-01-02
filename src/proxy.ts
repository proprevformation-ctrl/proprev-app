import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Rafraîchit la session Supabase et renvoie vers /connexion quand personne n'est connecté. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(liste) {
          liste.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          liste.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    const url = request.nextUrl.clone();
    url.pathname = "/connexion";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  // pages publiques : connexion, signature par lien, questionnaires des contrats d'apprentissage, documents Qualiopi à remplir, formulaires « rejoindre », réclamation, médiation et signalement (parler) et leur suivi, émargement et espaces personnels (chaque route vérifie son jeton), tâche d'envoi des mails, agents Claude (clé vérifiée par la route), fichiers statiques, application téléphone (manifeste, icônes, page hors connexion, lien avec le Play Store) et politique de confidentialité
  matcher: ["/((?!connexion|auth|signer|questionnaire|document/|rejoindre|emarger|espace|parler|suivi/|api/cron|api/agents|api/signer|api/document/|api/suivi/|api/emarger|api/espace|api/seances|_next/static|_next/image|favicon.ico|manifest.webmanifest|icones/|cours-images/|sw.js|hors-connexion.html|\\.well-known/|confidentialite).*)"],
};
