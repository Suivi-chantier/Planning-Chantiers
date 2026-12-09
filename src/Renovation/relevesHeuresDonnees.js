// ─────────────────────────────────────────────────────────────────────────────
// Relevés d'heures — lecture des données (tâche 2 du projet
// docs/projets/releves-heures.md). LECTURE SEULE : aucune écriture.
//
//   - pointages : fetchPointages (src/pointages.js), la MÊME fonction que la
//     page « Heures des salariés » → même chiffre ;
//   - comptes rendus : même requête que « Heures des salariés »
//     (date_rapport au format ISO ou JJ/MM/AAAA) ;
//   - noms complets : fonction noms_ouvriers_releves() (migration
//     20261209121141, accord de François du 09/12/2026 : admin et comptable
//     lisent le nom et le rôle des ouvriers, rien d'autre).
//
// Les calculs sont faits par le module pur relevesHeures.mjs. Chaque lecture
// en échec est renvoyée comme telle (jamais confondue avec « aucune donnée »).
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { fetchPointages } from "../pointages";
import { joursDuMois, lundiDe, ajouterJours } from "./relevesHeures.js";

const msg = (e) => (e && (e.message || String(e))) || "erreur inconnue";

/** Plage lue pour un mois : semaines ISO complètes qui touchent le mois. */
export function plageLecture(mois) {
  const jours = joursDuMois(mois);
  const du = lundiDe(jours[0]);
  const au = ajouterJours(lundiDe(jours[jours.length - 1]), 6);
  return { du, au };
}

function datesEntre(du, au) {
  const out = [];
  for (let d = du; d <= au; d = ajouterJours(d, 1)) out.push(d);
  return out;
}

/**
 * Données d'un mois.
 * @returns {Promise<{ pointages, rapports, noms: Array|null, erreurNoms: string|null, erreur: string|null }>}
 */
export async function chargerDonneesReleves(mois) {
  try {
    const { du, au } = plageLecture(mois);
    const pointages = await fetchPointages({ dateFrom: du, dateTo: au });
    const datesISO = datesEntre(du, au);
    const datesFR = datesISO.map((s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`);
    const { data: rapports, error: errR } = await supabase
      .from("rapports")
      .select("id,ouvrier,date_rapport,statut")
      .in("date_rapport", [...datesISO, ...datesFR]);
    if (errR) return { erreur: `comptes rendus illisibles (${msg(errR)})` };
    const { data: noms, error: errN } = await supabase.rpc("noms_ouvriers_releves");
    return {
      pointages: pointages || [],
      rapports: rapports || [],
      noms: errN ? null : (noms || []),
      erreurNoms: errN ? msg(errN) : null,
      erreur: null,
    };
  } catch (e) {
    return { erreur: msg(e) };
  }
}
