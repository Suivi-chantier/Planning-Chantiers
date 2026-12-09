// ─────────────────────────────────────────────────────────────────────────────
// Argent produit dans la journée, affiché dans les comptes rendus validés de
// la page « Validation fin de journée » (demande de François du 01/12/2026).
//
// MÊME CHIFFRE = MÊME SERVICE : c'est la « production » du Bilan, sur un seul
// jour. Rien n'est recalculé : on LIT la colonne production_cumulee des
// relevés journaliers (chantier_releves_journaliers, écrits par le serveur à
// chaque validation, avec le même calcul que le Phasage et le Bilan :
// Σ prix des ouvrages × avancement à la date). Production du jour J d'un
// chantier = relevé du jour J − dernier relevé avant J.
//
// Une impossibilité reste visible, jamais 0 € :
//   - pas de relevé ce jour-là                → « relevé pas encore calculé » ;
//   - relevé plus ancien que la dernière
//     validation de ce chantier ce jour-là    → « calcul en cours » ;
//   - aucun relevé avant ce jour (1er relevé
//     d'un chantier repris en cours de route) → « pas de relevé de départ ».
//
// Module PUR : aucune dépendance Supabase, aucune horloge, aucun effet de bord.
// ─────────────────────────────────────────────────────────────────────────────

import {
  indexerRelevesV3, releveAuPlusTardV3, productionEntreRelevesV3, semaineIsoV3, periodeSemaineV3, bornesComparaisonV3, ajouterJoursV3,
} from "./bilanPeriodeV3.mjs";
import { chantiersEnCoursBilanV1 } from "./bilanSemaineChiffresV1.mjs";

const str = v => (v == null ? "" : String(v).trim());
const num = v => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const round2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const jour = v => str(v).slice(0, 10);
const instant = v => {
  const t = Date.parse(str(v));
  return Number.isFinite(t) ? t : null;
};

export const EXPLICATION_PRODUCTION_JOUR =
  "Argent produit ce jour-là sur le chantier : valeur au devis des travaux avancés (prix des ouvrages × avancement gagné), "
  + "lue dans le relevé du soir — le même chiffre que la « production » du Bilan. Il compte tout l'avancement du jour "
  + "sur le chantier : celui des comptes rendus validés et les corrections faites au Phasage pour ce jour. "
  + "Les travaux hors devis ou sans prix n'en rapportent pas.";

export const EXPLICATION_PRODUCTION_SEMAINE =
  "Argent produit dans la semaine, tous chantiers en cours : même calcul et mêmes dates que la « Production de la période » "
  + "du Bilan semaine (du relevé de fin de la semaine précédente au relevé du vendredi, ou du week-end s'il a été travaillé). "
  + "Semaine en cours : jusqu'au jour affiché. Un Bilan déjà exporté reste figé : une correction faite après l'export "
  + "apparaît ici, et dans la ligne « Rectifications » du Bilan suivant.";

const TEXTES_INCONNU = Object.freeze({
  pas_de_releve: "relevé pas encore calculé",
  calcul_en_cours: "calcul en cours",
  sans_depart: "pas de relevé de départ",
  production_inconnue: "production inconnue dans le relevé",
});

export const fmtEurJour = v => {
  if (v == null) return "—";
  const r = Math.round(v);
  return `${r < 0 ? "−" : ""}${Math.abs(r).toLocaleString("fr-FR")} €`;
};

/**
 * @param {object} args
 * @param {string} args.date            jour affiché (AAAA-MM-JJ)
 * @param {Array}  args.releves         lignes { chantier_id, date_releve, production_cumulee, calcule_le }
 *                                      (au moins le relevé du jour et le dernier avant, par chantier)
 * @param {Array}  args.rapportsValides comptes rendus validés du jour { chantier_id, valide_le }
 * @returns {{ parChantier: object, total: number|null, totalConnu: number, nbChantiers: number,
 *            nbInconnus: number, texteTotal: string }}
 */
export function productionJourneeV1({ date, releves = [], rapportsValides = [] } = {}) {
  const d = jour(date);
  const idx = indexerRelevesV3(releves);
  const parChantier = {};
  const ids = [];
  for (const r of Array.isArray(rapportsValides) ? rapportsValides : []) {
    const id = str(r?.chantier_id);
    if (!id) continue;
    if (!parChantier[id]) { parChantier[id] = { chantierId: id, nbComptesRendus: 0, derniereValidation: null }; ids.push(id); }
    const c = parChantier[id];
    c.nbComptesRendus += 1;
    const t = instant(r?.valide_le);
    if (t != null && (c.derniereValidation == null || t > c.derniereValidation)) c.derniereValidation = t;
  }

  let totalConnu = 0, nbInconnus = 0;
  for (const id of ids) {
    const c = parChantier[id];
    const liste = idx.get(id) || [];
    const releveJour = liste.find(l => jour(l.date_releve) === d) || null;
    const avant = releveAuPlusTardV3(liste.filter(l => jour(l.date_releve) < d), d);
    let etat = "ok", montant = null;
    if (!releveJour) etat = "pas_de_releve";
    else if (c.derniereValidation != null && instant(releveJour.calcule_le) != null
      && instant(releveJour.calcule_le) < c.derniereValidation) etat = "calcul_en_cours";
    else if (!avant) etat = "sans_depart";
    else {
      const fin = num(releveJour.production_cumulee), dep = num(avant.production_cumulee);
      if (fin == null || dep == null) etat = "production_inconnue";
      else montant = round2(fin - dep);
    }
    c.etat = etat;
    c.montant = montant;
    c.texte = montant != null ? fmtEurJour(montant) : TEXTES_INCONNU[etat];
    delete c.derniereValidation;
    if (montant != null) totalConnu = round2(totalConnu + montant); else nbInconnus += 1;
  }

  const nbChantiers = ids.length;
  const total = nbChantiers > 0 && nbInconnus === 0 ? totalConnu : null;
  let texteTotal;
  if (nbChantiers === 0) texteTotal = "";
  else if (nbInconnus === 0) texteTotal = `${fmtEurJour(totalConnu)} produits`;
  else if (nbInconnus === nbChantiers) texteTotal = "argent produit : relevé pas encore disponible";
  else {
    const nbConnus = nbChantiers - nbInconnus;
    texteTotal = `${fmtEurJour(totalConnu)} produits sur ${nbConnus} chantier${nbConnus > 1 ? "s" : ""}`
      + ` · ${nbInconnus} chantier${nbInconnus > 1 ? "s" : ""} sans relevé à jour (total incomplet)`;
  }
  return { parChantier, total, totalConnu, nbChantiers, nbInconnus, texteTotal };
}

/** Date AAAA-MM-JJ décalée de n jours (calcul UTC). */
export function decalerJourProductionV1(iso, n) {
  const dt = new Date(`${jour(iso)}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

// ── Total de la semaine (demande de François du 01/12/2026) ─────────────────
// MÊME CHIFFRE QUE LE BILAN SEMAINE : mêmes bornes (bornesComparaisonV3 :
// départ = fin de la semaine précédente, fin = vendredi, ou le week-end s'il
// a été travaillé), mêmes chantiers (en cours, hors DÉPOT), même calcul par
// chantier (productionEntreRelevesV3). Semaine en cours : la fin est le jour
// affiché, le total est « à ce jour ».

/** Bornes de la semaine du jour affiché, à partir des jours travaillés du week-end. */
export function bornesSemaineProductionV1(date, joursTravailles = []) {
  const d = jour(date);
  const weekId = semaineIsoV3(d);
  const periode = weekId ? periodeSemaineV3(weekId) : null;
  if (!periode) return null;
  const bornes = bornesComparaisonV3(periode, joursTravailles);
  const complete = d >= bornes.dateFin;
  return { weekId, periode, bornes, dateFin: complete ? bornes.dateFin : d, complete };
}

/** Jours dont un pointage change les bornes de la semaine (samedi / dimanche avant et après). */
export function joursWeekEndSemaineV1(date) {
  const b = bornesSemaineProductionV1(date);
  if (!b) return [];
  const lundi = b.periode.debut;
  return [ajouterJoursV3(lundi, -2), ajouterJoursV3(lundi, -1), ajouterJoursV3(lundi, 5), ajouterJoursV3(lundi, 6)];
}

/**
 * @param {object} args
 * @param {string} args.date             jour affiché
 * @param {Array}  args.releves          relevés { chantier_id, date_releve, avancement, production_cumulee }
 * @param {Array}  args.chantiers        chantiers de l'application
 * @param {string[]} [args.joursTravailles] jours du week-end avec au moins une heure pointée
 */
export function productionSemaineV1({ date, releves = [], chantiers = [], joursTravailles = [] } = {}) {
  const b = bornesSemaineProductionV1(date, joursTravailles);
  if (!b) return null;
  const idx = indexerRelevesV3(releves);
  const parChantier = {};
  let totalConnu = 0, nbChantiers = 0, nbInconnus = 0;
  for (const c of chantiersEnCoursBilanV1(chantiers)) {
    const id = str(c.id);
    const liste = idx.get(id) || [];
    // Chantier qui a bougé dans la semaine : un relevé écrit entre le départ et la fin.
    if (!liste.some(l => jour(l.date_releve) > b.bornes.dateDepart && jour(l.date_releve) <= b.dateFin)) continue;
    const montant = productionEntreRelevesV3(releveAuPlusTardV3(liste, b.dateFin), releveAuPlusTardV3(liste, b.bornes.dateDepart));
    nbChantiers += 1;
    parChantier[id] = { chantierId: id, nom: str(c.nom), montant };
    if (montant == null) nbInconnus += 1; else totalConnu = round2(totalConnu + montant);
  }
  const n = Number(/W(\d+)/.exec(b.weekId)?.[1]);
  const jj = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return {
    weekId: b.weekId, numero: n, debut: b.periode.debut, dateDepart: b.bornes.dateDepart, dateFin: b.dateFin, complete: b.complete,
    parChantier, nbChantiers, nbInconnus, totalConnu,
    total: nbInconnus === 0 ? totalConnu : null,
    texteBornes: b.complete ? `semaine complète, même chiffre que le Bilan semaine`
      : `du lundi ${jj(b.periode.debut)} au ${jj(b.dateFin)} inclus · semaine en cours`,
    texteInconnus: nbInconnus > 0 ? `${nbInconnus} chantier${nbInconnus > 1 ? "s" : ""} sans relevé exploitable (hors total)` : "",
  };
}
