// src/Invest/opportunites/supports/carteConseillerSupabase.js — lectures en base
// de la carte du conseiller du bien (tâche 3h réseaux). Les règles
// (rapprochement, repli, validations, droits) sont dans carteConseiller.mjs ;
// ici, uniquement Supabase.
//
// Colonnes nommées une par une (jamais select *) : de la fiche collaborateur,
// seuls id, nom, email, actif ; de la carte, seuls photo, téléphone pro,
// WhatsApp et lien de rendez-vous. Le rôle, les branches et les droits ne sont
// jamais lus.
//
// Une lecture refusée par la base (droits) rend une liste VIDE, pas une erreur :
// on ne lit donc que si le rôle le permet (peutLireCarteConseiller), sinon on le
// dit (code « droits »). Une vraie erreur est rendue comme telle (code « erreur »),
// jamais comme « pas de conseiller ».
import { classerTexteConseiller, rapprocherConseiller, peutLireCarteConseiller } from "./carteConseiller.js";

const msg = (e) => e?.message || "erreur inconnue";

/**
 * @param {object} supabase
 * @param {object} p
 * @param {object} p.bien  ligne invest_biens (seul `conseiller_profero` est lu)
 * @param {string} p.role  rôle de l'utilisateur connecté
 * @returns {Promise<{ ok: true, statut, texte, utilisateur?, carte? } | { ok: false, code: "droits"|"erreur", erreur: string, texte: string }>}
 */
export async function lireConseillerDuBien(supabase, { bien, role } = {}) {
  const texte = typeof bien?.conseiller_profero === "string" ? bien.conseiller_profero.trim() : "";
  const classe = classerTexteConseiller(texte);
  if (classe !== "a_rapprocher") return { ok: true, statut: classe, texte };
  if (!peutLireCarteConseiller(role)) return { ok: false, code: "droits", erreur: "carte lisible par l'administrateur seulement", texte };
  try {
    const u = await supabase.from("utilisateurs").select("id,nom,email,actif");
    if (u.error) return { ok: false, code: "erreur", erreur: `fiches collaborateurs illisibles : ${msg(u.error)}`, texte };
    const r = rapprocherConseiller(texte, u.data || []);
    if (r.statut !== "trouve") return { ok: true, ...r };
    const k = await supabase.from("invest_conseiller_cartes").select("photo,telephone_pro,whatsapp,lien_rdv").eq("utilisateur_id", r.utilisateur.id).maybeSingle();
    if (k.error) return { ok: false, code: "erreur", erreur: `carte illisible : ${msg(k.error)}`, texte };
    return { ok: true, statut: "trouve", texte, utilisateur: r.utilisateur, carte: k.data || null };
  } catch (e) {
    return { ok: false, code: "erreur", erreur: msg(e), texte };
  }
}
