import "server-only";
import { randomBytes } from "node:crypto";
import { empreinte } from "@/lib/signature";
import { supabaseAdmin } from "@/lib/supabase/admin";

const hacher = (cle: string) => empreinte(new TextEncoder().encode(cle));

/** Crée une clé au hasard (256 bits). Seule l'empreinte va dans la base. */
export function nouvelleCle() {
  const cle = `cockpit_${randomBytes(32).toString("hex")}`;
  return { cle, empreinte: hacher(cle) };
}

/** Vérifie la clé d'un agent Claude et note son passage. */
export async function agentAutorise(request: Request) {
  const cle = /^Bearer (cockpit_[0-9a-f]{64})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!cle) return false;
  const { data, error } = await supabaseAdmin().from("acces_agents").update({ dernier_passage: new Date().toISOString() })
    .eq("empreinte", hacher(cle)).is("revoque_le", null).select("id");
  if (error) throw new Error(error.message);
  return data.length === 1;
}
