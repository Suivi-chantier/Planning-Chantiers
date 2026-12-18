// ─────────────────────────────────────────────────────────────────────────────
// « Tout le chantier sur un écran » — Phasage sur téléphone (projet « Phasage
// sur téléphone, interface repensée (v2) », tâche 2).
//
// Module PUR (façade vueChantierMobilePhasage.js) : aucun accès Supabase,
// aucune horloge, aucun effet de bord. Les données arrivent en paramètre : les
// ouvrages et les lots déjà chargés par l'écran, l'index des pointages, les
// avancements de lot déjà calculés par l'écran, les pièces, et la date du jour
// (pour « Cette semaine »).
//
// AUCUNE NOUVELLE RÈGLE DE CALCUL : on regroupe, on compte et on filtre avec
// les fonctions que l'écran utilise déjà :
//   - avancement d'un ouvrage : avancementOuvrage (chantierFinance), 0 s'il n'a
//     aucune tâche — comme la bulle de la colonne Ouvrages ;
//   - avancement d'un lot : celui de l'écran (fin.lots[].avancement), reçu en
//     paramètre ;
//   - tâche finie : avancement (borné 0-100, comme la carte de tâche) ≥ 100 ;
//   - tâche dépassée : heures réelles > heures vendues (couleurDepassement,
//     tacheHeuresReelles, tacheHeuresVendues), hors tâche « hors devis » —
//     exactement la règle qui met ses heures en rouge sur la carte ;
//   - ouvrage / lot fini : avancement ≥ 100 (la règle qui les met en vert).
// ─────────────────────────────────────────────────────────────────────────────

import {
  avancementOuvrage, tacheHeuresReelles, tacheHeuresVendues, couleurDepassement,
  tacheHorsDevis, ouvragesDuLot,
} from "../chantierFinance.mjs";
import { libelleOuvrage } from "./libellesPhasageV1.mjs";
import { SANS_PIECE } from "./piecesPhasageV1.mjs";
import { LOT_SANS_LOT } from "./rechercheTachesPhasage.mjs";

const liste = (v) => (Array.isArray(v) ? v : []);

// Avancement d'une tâche tel que l'affiche sa carte (0 à 100, entier).
export const avancementTacheAffiche = (t) => Math.max(0, Math.min(100, parseInt(t?.avancement) || 0));
export const tacheFinie = (t) => avancementTacheAffiche(t) >= 100;
// Même règle que les heures en rouge de la carte de tâche.
export const tacheDepassee = (t, pointagesParTache) => !tacheHorsDevis(t)
  && couleurDepassement(tacheHeuresReelles(t, pointagesParTache), tacheHeuresVendues(t)) != null;

// ── Semaine en cours (lundi → dimanche), sans horloge : la date du jour
// arrive en paramètre (« AAAA-MM-JJ »). Calcul de calendrier pur.
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
function joursDepuis1970(a, m, j) {
  const y = m <= 2 ? a - 1 : a;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + j - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
function dateDepuisJours(z) {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const j = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const a = yoe + era * 400 + (m <= 2 ? 1 : 0);
  const d2 = (n) => String(n).padStart(2, "0");
  return `${a}-${d2(m)}-${d2(j)}`;
}
/** Semaine (lundi → dimanche) contenant la date donnée ; null si date illisible. */
export function semaineDe(dateISO) {
  const r = ISO.exec(String(dateISO ?? "").slice(0, 10));
  if (!r) return null;
  const z = joursDepuis1970(Number(r[1]), Number(r[2]), Number(r[3]));
  const rangDuJour = (((z + 3) % 7) + 7) % 7;          // 0 = lundi (1970-01-01 = jeudi)
  return { lundi: dateDepuisJours(z - rangDuJour), dimanche: dateDepuisJours(z - rangDuJour + 6) };
}
const datePrevue = (t) => {
  const d = String(t?.date_prevue ?? "").slice(0, 10);
  return ISO.test(d) ? d : null;
};
export const tacheDansSemaine = (t, semaine) => {
  const d = datePrevue(t);
  return !!(d && semaine && d >= semaine.lundi && d <= semaine.dimanche);
};

/** Ligne compacte d'un ouvrage : comptes et avancement, sans nouveau calcul. */
export function ligneOuvrage(o, pointagesParTache) {
  const taches = liste(o?.taches).filter(Boolean);
  const nbTaches = taches.length;
  const avancement = nbTaches > 0 ? avancementOuvrage(o) : 0;
  return {
    id: o.id,
    lotId: o.lot_id || null,
    nom: libelleOuvrage(o) || "(sans libellé)",
    nbTaches,
    nbFinies: taches.filter(tacheFinie).length,
    nbDepassees: taches.filter(t => tacheDepassee(t, pointagesParTache)).length,
    avancement,
    fini: nbTaches > 0 && avancement >= 100,
    ouvrage: o,
  };
}

/**
 * Vue « tout le chantier » du téléphone.
 * @param {object} p
 * @param {Array}  p.ouvrages          ouvrages du phasage
 * @param {Array}  p.lots              lots { id, label, couleur }
 * @param {object} [p.pointagesParTache] index des pointages (indexPointagesParTache)
 * @param {object} [p.avancementLots]  { lotId | "_orphans": avancement affiché par l'écran }
 * @param {Array}  [p.pieces]          pièces du chantier (piecesDuPhasage)
 * @param {boolean}[p.resteAFaire]     masque les ouvrages finis
 * @param {boolean}[p.cetteSemaine]    garde les ouvrages ayant une tâche prévue cette semaine
 * @param {boolean}[p.parPiece]        regroupe par pièce au lieu de par lot
 * @param {string} [p.aujourdhui]      date du jour « AAAA-MM-JJ » (pour « Cette semaine »)
 * @returns {{
 *   mode: "lots"|"pieces",
 *   groupes: Array,          // lots (ou pièces) à afficher, avec leurs lignes
 *   groupesTermines: Array,  // lots entièrement terminés (repliés en bas)
 *   lotsVides: Array,        // lots sans aucun ouvrage
 *   nbOuvragesFinisMasques: number,
 *   semaine: {lundi, dimanche}|null,
 *   aucuneDatePrevue: boolean, // « Cette semaine » demandé mais aucune tâche datée
 *   dateIllisible: boolean,    // « Cette semaine » demandé sans date du jour lisible
 *   aucunePiece: boolean,      // « Par pièce » demandé mais aucune pièce définie
 *   nbLignes: number,
 * }}
 */
export function vueChantierMobile({
  ouvrages, lots, pointagesParTache = null, avancementLots = {}, pieces = [],
  resteAFaire = false, cetteSemaine = false, parPiece = false, aujourdhui = null,
} = {}) {
  const O = liste(ouvrages).filter(Boolean);
  const L = liste(lots).filter(Boolean);
  const P = liste(pieces).filter(p => p && p.id);
  const lignes = new Map(O.map(o => [o.id, ligneOuvrage(o, pointagesParTache)]));

  const semaine = cetteSemaine ? semaineDe(aujourdhui) : null;
  const aucuneDatePrevue = cetteSemaine && !O.some(o => liste(o.taches).some(t => datePrevue(t)));
  const dateIllisible = cetteSemaine && !semaine;

  let nbOuvragesFinisMasques = 0;
  const garder = (o) => {
    const l = lignes.get(o.id);
    if (cetteSemaine && !liste(o.taches).some(t => tacheDansSemaine(t, semaine))) return false;
    if (resteAFaire && l.fini) { nbOuvragesFinisMasques++; return false; }
    return true;
  };
  const visibles = new Set(O.filter(garder).map(o => o.id));

  const base = { semaine, aucuneDatePrevue, dateIllisible, nbOuvragesFinisMasques, lotsVides: [] };

  if (parPiece) {
    const connues = new Set(P.map(p => p.id));
    const groupes = [...P.map(p => ({ id: p.id, nom: p.nom })), { id: SANS_PIECE, nom: "Sans pièce" }].map(g => {
      const lignesG = [];
      let nbTachesG = 0;
      for (const o of O) {
        if (!visibles.has(o.id)) continue;
        const ts = liste(o.taches).filter(Boolean);
        // Une pièce inconnue (supprimée) compte comme « sans pièce », comme
        // grouperParPiece ; un ouvrage sans tâche est rangé « Sans pièce ».
        const ici = g.id === SANS_PIECE
          ? ts.filter(t => !(t.piece_id && connues.has(t.piece_id)))
          : ts.filter(t => t.piece_id === g.id);
        if (ici.length === 0 && !(g.id === SANS_PIECE && ts.length === 0)) continue;
        nbTachesG += ici.length;
        lignesG.push({ ...lignes.get(o.id), nbTachesPiece: ici.length });
      }
      return { type: "piece", id: g.id, label: g.nom, couleur: null, nbOuvrages: lignesG.length, nbTaches: nbTachesG, lignes: lignesG };
    }).filter(g => g.lignes.length > 0);
    return {
      ...base, mode: "pieces", groupes, groupesTermines: [], aucunePiece: P.length === 0,
      nbLignes: groupes.reduce((s, g) => s + g.lignes.length, 0),
    };
  }

  // Par lot : lots dans l'ordre de la liste, puis « Sans lot » (ouvrage sans
  // lot ou rattaché à un lot inconnu), comme la colonne Lots.
  const tous = [...L.map(l => ({ id: l.id, label: l.label || "Lot", couleur: l.couleur || null })),
    { id: LOT_SANS_LOT, label: "Sans lot", couleur: null }];
  const groupes = [];
  const groupesTermines = [];
  const lotsVides = [];
  for (const l of tous) {
    const du = ouvragesDuLot(O, L, l.id);
    if (du.length === 0) { if (l.id !== LOT_SANS_LOT) lotsVides.push(l); continue; }
    const avancement = Number(avancementLots?.[l.id]) || 0;
    const g = {
      type: "lot", ...l, avancement, termine: avancement >= 100, nbOuvrages: du.length,
      lignes: du.filter(o => visibles.has(o.id)).map(o => lignes.get(o.id)),
    };
    if (g.lignes.length === 0) continue;
    (g.termine ? groupesTermines : groupes).push(g);
  }
  return {
    ...base, mode: "lots", groupes, groupesTermines, lotsVides, aucunePiece: false,
    nbLignes: [...groupes, ...groupesTermines].reduce((s, g) => s + g.lignes.length, 0),
  };
}
