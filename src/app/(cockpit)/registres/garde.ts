import "server-only";
import { redirect } from "next/navigation";
import { moi, peutEcrire } from "@/lib/auth";
import { supabaseServeur } from "@/lib/supabase/server";

/** Direction et gestion. Pour les signalements et les médiations, la base ne montre les fiches qu'aux personnes choisies. */
export async function garde() {
  const m = await moi();
  if (!peutEcrire(m.role, "tout")) redirect("/");
  return { m, sb: await supabaseServeur() };
}
