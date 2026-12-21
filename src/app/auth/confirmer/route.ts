import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseServeur } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["invite", "recovery", "magiclink", "email", "signup", "email_change"];

/**
 * Lien reçu par e-mail (invitation ou mot de passe oublié).
 * Les modèles d'e-mail Supabase pointent ici avec ?token_hash=…&type=… (ou ?code=… avec les modèles par défaut)
 */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const tokenHash = p.get("token_hash");
  const type = p.get("type") as EmailOtpType | null;
  const suite = p.get("next") ?? "/mot-de-passe";
  const destination = request.nextUrl.clone();
  destination.search = "";

  const code = p.get("code");
  if ((tokenHash && type && TYPES.includes(type)) || code) {
    const supabase = await supabaseServeur();
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ type: type!, token_hash: tokenHash! });
    if (!error) {
      // seulement un chemin interne, jamais une autre adresse
      destination.pathname = suite.startsWith("/") && !suite.startsWith("//") ? suite : "/mot-de-passe";
      return NextResponse.redirect(destination);
    }
  }
  destination.pathname = "/connexion";
  destination.searchParams.set("erreur", "lien");
  return NextResponse.redirect(destination);
}
