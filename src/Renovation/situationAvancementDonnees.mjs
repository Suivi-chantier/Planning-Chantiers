// ─────────────────────────────────────────────────────────────────────────────
// situationAvancementDonnees — sélection des chantiers et des devis du tableau
// d'avancement des situations, et rattachement devis ProGBat → chantier de
// l'application (projet « Tableau d'avancement des situations », tâche 1b ;
// docs/projets/tableau-avancement-situations.md).
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour arrive en
// paramètre), aucun effet de bord. Façade front : situationAvancementDonnees.js.
// Lectures : situationAvancementLecture.js. Calcul des colonnes A à R :
// situationAvancement.mjs (tâche 1a) — ce module ne calcule AUCUNE colonne, il
// prépare ses entrées.
//
// RATTACHEMENT D'UN DEVIS SIGNÉ À UN CHANTIER DE L'APPLICATION
// Seuls les devis ACCEPTÉS (statut ProGBat 1) encore présents dans ProGBat.
// Règles, dans l'ordre ; la première qui donne UN SEUL chantier l'emporte, une
// règle qui en donne plusieurs rend le devis « ambigu » (non rattaché) :
//   1. factures : toutes les factures ProGBat du devis
//      (chantier_factures_client.progbat_quote_id) sont sur le même chantier ;
//   2. chantier ProGBat : un seul chantier de l'appli porte le même
//      progbat_yard_id que le devis ;
//   3. affaire ProGBat : un seul chantier de l'appli porte le même
//      progbat_business_id que le devis ;
//   4. même chantier ProGBat qu'un devis rattaché : le devis n'a ni facture ni
//      lien direct, mais les devis du même chantier ProGBat (yardId) rattachés
//      par les règles 1 à 3 vont TOUS au même chantier de l'appli.
// Puis un affinage, sans ambiguïté seulement :
//   5. « LOT n » : le chantier trouvé n'a pas de numéro de logement dans son nom
//      (ex. « BRIOLLAY »), le libellé du devis dit « LOT n », et UN SEUL chantier
//      de la même opération a le numéro n dans son nom (« … APPT n »,
//      « … LOT n », « … APPARTEMENT n », « … LOGEMENT n ») → ce chantier.
//      Sinon le devis reste sur le chantier trouvé (le motif le dit).
// Aucun rattachement par ressemblance de noms : Tourbouton 101 / 102 (affaire
// 59, sans facture ni lien), Fougeray, Prod'homme… restent « non rattachés »
// et sont listés à l'écran, jamais omis en silence.
//
// CHANTIERS DU TABLEAU : règle unique estChantierActif() (non terminé, non
// archivé, ni « à l'étude » ni « perdu »). Un devis rattaché à un chantier hors
// tableau (terminé, à l'étude, archivé) est listé avec la raison.
//
// TÂCHE 3c — LITIGES ET CHANTIERS FINIS (règles de François) :
//   - un chantier en litige à la date de la situation (chantiers_litiges : du
//     ≤ date, pas levé à la date) va dans le bloc « Litiges / protocole en
//     cours », quel que soit son statut (sauf archivé) ;
//   - un chantier « terminé » (non archivé) dont la date de fin (dernier
//     passage en « terminé » du journal des statuts) tombe APRÈS le début de
//     la période reste dans le tableau de cette situation (terminé dans la
//     période, ou après la date : il était encore en cours) ; terminé dans la
//     période, il figure AUSSI dans la liste « Chantiers finis » ;
//   - les autres chantiers terminés (date de fin au plus tard au début de la
//     période, ou INCONNUE) sont dans la liste « Chantiers finis » ; une date
//     inconnue est dite, jamais inventée (on ne peut alors pas savoir s'il
//     était encore en cours : la liste le dit).
//
// BASE INTERVENANTE (décision de François du 12/12/2026) : les chantiers qui
// reçoivent un devis de l'affaire ProGBat 61 (Briollay, 7 lots) partent des
// chiffres de l'intervenante ; tant que cette base n'est pas reprise
// (tâche 5), leurs lignes affichent « base intervenante à reprendre ».
// ─────────────────────────────────────────────────────────────────────────────

import { estChantierActif, estChantierArchive, estChantierTermine, estChantierHorsExploitation } from "./chantierActif.mjs";
import { litigeALaDate, noteLitige, dateFinChantier, lignesChantiersFinis } from "./situationAvancementSaisies.mjs";

export const STATUT_DEVIS_ACCEPTE = 1;
/** Affaires ProGBat dont les chantiers partent de la base de l'intervenante. */
export const AFFAIRES_BASE_INTERVENANTE = Object.freeze([61]);

export const REGLE_RATTACHEMENT = Object.freeze({
  FACTURES: "factures",
  CHANTIER_PROGBAT: "chantier_progbat",
  AFFAIRE_PROGBAT: "affaire_progbat",
  MEME_CHANTIER_PROGBAT: "meme_chantier_progbat",
  LOT: "lot",
});

const str = (v) => (v == null ? "" : String(v).trim());
const cle = (v) => (v == null || v === "" ? null : String(v));
const nombre = (v) => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };

// ── Dates de situation ──────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, "0");
const dernierJour = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate(); // m : 1..12

/**
 * Dates de situation possibles (le 15 et le dernier jour de chaque mois),
 * échues au plus tard `aujourdhui`, de la plus récente à la plus ancienne.
 */
export function datesSituation(aujourdhui, nombreDates = 24) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(aujourdhui).slice(0, 10));
  if (!m) return [];
  let a = Number(m[1]); let mo = Number(m[2]);
  const auj = `${m[1]}-${m[2]}-${m[3]}`;
  const out = [];
  while (out.length < nombreDates) {
    const fin = `${a}-${pad(mo)}-${pad(dernierJour(a, mo))}`;
    const quinze = `${a}-${pad(mo)}-15`;
    if (fin <= auj) out.push(fin);
    if (out.length < nombreDates && quinze <= auj) out.push(quinze);
    mo -= 1; if (mo === 0) { mo = 12; a -= 1; }
  }
  return out;
}

/** La date de situation par défaut : la plus récente échue. */
export function dateSituationParDefaut(aujourdhui) {
  return datesSituation(aujourdhui, 1)[0] || null;
}

/** Une date est-elle une date de situation (le 15 ou le dernier jour du mois) ? */
export function estDateSituation(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(date));
  if (!m) return false;
  const j = Number(m[3]);
  return j === 15 || j === dernierJour(Number(m[1]), Number(m[2]));
}

// ── Textes ──────────────────────────────────────────────────────────────────
const ENTITES = { "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'", "&rsquo;": "’", "&eacute;": "é", "&egrave;": "è" };
/** Libellé ProGBat (souvent du HTML) en texte d'une ligne. */
export function texteDevis(objet) {
  return str(objet)
    .replace(/<br\s*\/?>/gi, " ").replace(/<\/(p|div|li)>/gi, " ").replace(/<[^>]*>/g, "")
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITES[e.toLowerCase()] ?? " ")
    .replace(/\s+/g, " ").trim();
}

const sansAccents = (s) => str(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Numéro de lot cité par le libellé d'un devis (« LOT 3 - … » → 3), sinon null. */
export function numeroLotDevis(objet) {
  const t = sansAccents(texteDevis(objet));
  const tous = [...t.matchAll(/\blot\s*(?:n\s*°?\s*|no\.?\s*)?(\d{1,3})\b/g)].map((x) => Number(x[1]));
  const distincts = [...new Set(tous)];
  return distincts.length === 1 ? distincts[0] : null;
}

/** Numéro de logement porté par le nom d'un chantier (« BRIOLLAY APPT 3 » → 3), sinon null. */
export function numeroLogementChantier(nom) {
  const t = sansAccents(nom);
  const tous = [...t.matchAll(/\b(?:appt|appart(?:ement)?|lot|logement)\s*(?:n\s*°?\s*)?(\d{1,3})\b/g)].map((x) => Number(x[1]));
  const distincts = [...new Set(tous)];
  return distincts.length === 1 ? distincts[0] : null;
}

// ── Rattachement ────────────────────────────────────────────────────────────
/** Le devis compte-t-il pour le tableau (accepté, encore dans ProGBat) ? */
export function estDevisSigne(d) {
  return nombre(d?.statut) === STATUT_DEVIS_ACCEPTE && d?.present_dans_progbat !== false && idDevis(d) != null;
}
const idDevis = (d) => cle(d?.progbat_quote_id ?? d?.id);

/**
 * Rattache chaque devis signé à un chantier de l'application.
 * @param {Array} devis     lignes progbat_devis
 * @param {Array} chantiers chantiers (tous, archivés compris) : id, nom, operation_id,
 *                          progbat_yard_id, progbat_business_id, statut, archive_le
 * @param {Array} factures  lignes chantier_factures_client (chantier_id, progbat_quote_id)
 * → [{ devis, chantierId|null, regle|null, motif, ambigu }]
 */
export function rattacherDevis({ devis = [], chantiers = [], factures = [] } = {}) {
  const chParId = new Map((chantiers || []).filter((c) => c?.id != null).map((c) => [String(c.id), c]));
  const nomCh = (id) => str(chParId.get(id)?.nom) || id;
  const vivants = (chantiers || []).filter((c) => c?.id != null && !estChantierArchive(c));
  const chantiersFactures = new Map();
  (factures || []).forEach((f) => {
    const q = cle(f?.progbat_quote_id); const c = cle(f?.chantier_id);
    if (!q || !c) return;
    if (!chantiersFactures.has(q)) chantiersFactures.set(q, new Set());
    chantiersFactures.get(q).add(c);
  });
  const parChamp = (champ, valeur) => (valeur == null ? [] : vivants.filter((c) => cle(c[champ]) === valeur).map((c) => String(c.id)));

  const signes = (devis || []).filter(estDevisSigne);
  const res = new Map();
  // Règles 1 à 3
  signes.forEach((d) => {
    const id = idDevis(d);
    const fact = [...(chantiersFactures.get(id) || [])];
    if (fact.length === 1) {
      res.set(id, { devis: d, chantierId: fact[0], regle: REGLE_RATTACHEMENT.FACTURES, ambigu: false,
        motif: `Rattaché par ses factures ProGBat : toutes sont sur le chantier « ${nomCh(fact[0])} ».` });
      return;
    }
    if (fact.length > 1) {
      res.set(id, { devis: d, chantierId: null, regle: null, ambigu: true,
        motif: `Ambigu : ses factures ProGBat sont sur plusieurs chantiers (${fact.map(nomCh).join(", ")}).` });
      return;
    }
    for (const [champ, regle, nomRegle] of [["progbat_yard_id", REGLE_RATTACHEMENT.CHANTIER_PROGBAT, "chantier ProGBat"], ["progbat_business_id", REGLE_RATTACHEMENT.AFFAIRE_PROGBAT, "affaire ProGBat"]]) {
      const v = cle(d[champ]);
      const cands = parChamp(champ, v);
      if (cands.length === 1) {
        res.set(id, { devis: d, chantierId: cands[0], regle, ambigu: false, motif: `Rattaché par le ${nomRegle} n°${v}, lié au chantier « ${nomCh(cands[0])} ».` });
        return;
      }
      if (cands.length > 1) {
        res.set(id, { devis: d, chantierId: null, regle: null, ambigu: true, motif: `Ambigu : plusieurs chantiers portent le ${nomRegle} n°${v} (${cands.map(nomCh).join(", ")}).` });
        return;
      }
    }
    res.set(id, { devis: d, chantierId: null, regle: null, ambigu: false,
      motif: "Non rattaché : aucune facture ProGBat sur ce devis, et aucun chantier de l'application ne porte son chantier ni son affaire ProGBat." });
  });
  // Règle 4 : même chantier ProGBat (yardId) qu'un devis rattaché
  const chantierParYard = new Map();
  res.forEach((r) => {
    const y = cle(r.devis.progbat_yard_id);
    if (!y || !r.chantierId) return;
    if (!chantierParYard.has(y)) chantierParYard.set(y, new Set());
    chantierParYard.get(y).add(r.chantierId);
  });
  res.forEach((r, id) => {
    if (r.chantierId || r.ambigu) return;
    const y = cle(r.devis.progbat_yard_id);
    const cands = y ? [...(chantierParYard.get(y) || [])] : [];
    if (cands.length === 1) {
      res.set(id, { ...r, chantierId: cands[0], regle: REGLE_RATTACHEMENT.MEME_CHANTIER_PROGBAT,
        motif: `Rattaché sans facture : même chantier ProGBat (n°${y}) que les autres devis de « ${nomCh(cands[0])} ».` });
    } else if (cands.length > 1) {
      res.set(id, { ...r, ambigu: true, motif: `Ambigu : les devis du même chantier ProGBat (n°${y}) sont sur plusieurs chantiers (${cands.map(nomCh).join(", ")}).` });
    }
  });
  // Règle 5 : affinage « LOT n »
  res.forEach((r, id) => {
    if (!r.chantierId) return;
    const ch = chParId.get(r.chantierId);
    const n = numeroLotDevis(r.devis.objet);
    if (n == null || !ch || numeroLogementChantier(ch.nom) != null || ch.operation_id == null) return;
    const freres = vivants.filter((c) => String(c.id) !== String(ch.id) && cle(c.operation_id) === cle(ch.operation_id) && numeroLogementChantier(c.nom) === n);
    if (freres.length === 1) {
      res.set(id, { ...r, chantierId: String(freres[0].id), regle: REGLE_RATTACHEMENT.LOT,
        motif: `${r.motif} Affiné par le libellé « LOT ${n} » : un seul chantier de la même opération porte le n°${n} (« ${str(freres[0].nom)} »).` });
    } else {
      res.set(id, { ...r, motif: `${r.motif} Libellé « LOT ${n} » : ${freres.length === 0 ? "aucun" : "plusieurs"} chantier${freres.length > 1 ? "s" : ""} de la même opération ne porte${freres.length > 1 ? "nt" : ""} le n°${n}, le devis reste sur « ${str(ch.nom)} ».` });
    }
  });
  return [...res.values()];
}

// ── Date de signature d'un devis ────────────────────────────────────────────
// Règle unique (tableau d'avancement, % facturé des autres pages — tâche 6a) :
// date du passage au statut accepté, à défaut date du document.
/** Date de signature d'un devis ProGBat (« AAAA-MM-JJ »), ou null. */
export const dateSignatureDevis = (d) => str(d?.statut_le).slice(0, 10) || str(d?.date_document).slice(0, 10) || null;
/** Un devis signé après `date` n'existe pas encore à cette date (date inconnue : compté). */
export const devisSigneALaDate = (d, date) => { const s = dateSignatureDevis(d); return !date || s == null || s <= date; };

// ── Préparation des entrées du calcul ───────────────────────────────────────
const raisonHorsTableau = (c) => {
  if (!c) return "chantier inconnu de l'application";
  if (estChantierArchive(c)) return "chantier archivé";
  if (estChantierTermine(c)) return "chantier terminé (liste « Chantiers finis »)";
  if (estChantierHorsExploitation(c)) return `chantier ${str(c.statut) === "perdu" ? "perdu" : "à l'étude"}`;
  return "chantier hors exploitation";
};

/**
 * Prépare les entrées de calculerSituationAvancement (situationAvancement.mjs)
 * et ce que l'écran doit montrer à côté du tableau.
 *
 * @param {Array} devis       lignes progbat_devis (toutes : le module filtre les signés)
 * @param {Array} chantiers   chantiers (archivés compris)
 * @param {Array} operations  opérations, dans l'ordre d'affichage
 * @param {Array} factures    lignes chantier_factures_client (source progbat)
 * @param {string} dateSituation "AAAA-MM-JJ" : un devis signé APRÈS cette date n'est pas compté
 * → { chantiers, operations, devis, baseRequise, nonRattaches, horsTableau, rattachements }
 */
export function preparerSituation({ devis = [], chantiers = [], operations = [], factures = [], dateSituation,
  litiges = [], journalStatut = [], debutPeriode = null } = {}) {
  const date = str(dateSituation).slice(0, 10);
  const debut = str(debutPeriode).slice(0, 10) || null;
  const rattachements = rattacherDevis({ devis, chantiers, factures });
  const chParId = new Map((chantiers || []).filter((c) => c?.id != null).map((c) => [String(c.id), c]));
  // Tâche 3c : litiges à la date, chantiers terminés (date de fin du journal des statuts).
  const litigeDe = new Map();
  const fins = new Map();
  (chantiers || []).filter((c) => c?.id != null && !estChantierArchive(c)).forEach((c) => {
    const l = date ? litigeALaDate(litiges, c.id, date) : null;
    if (l) { litigeDe.set(String(c.id), l); return; }
    if (estChantierTermine(c)) fins.set(String(c.id), dateFinChantier(journalStatut, c.id));
  });
  const termineDansSituation = (c) => {
    const f = fins.get(String(c.id));
    return !!(f?.date && debut && f.date > debut);
  };
  const auTableau = (chantiers || []).filter((c) => c?.id != null && (litigeDe.has(String(c.id)) || estChantierActif(c) || termineDansSituation(c)));
  const idsTableau = new Set(auTableau.map((c) => String(c.id)));
  const finisIds = [...fins.keys()].filter((id) => {
    const f = fins.get(id);
    return !f.date || !debut || f.date <= date;
  });
  const devisFinis = new Map(finisIds.map((id) => [id, []]));

  // Un devis signé après la date de la situation n'existe pas encore à cette date.
  const dateSignature = dateSignatureDevis;
  const signeALaDate = (d) => devisSigneALaDate(d, date);

  const devisTableau = [];
  const nonRattaches = [];
  const horsTableau = [];
  const baseRequise = new Set();
  rattachements.forEach((r) => {
    const d = r.devis;
    if (!signeALaDate(d)) return;
    const resume = {
      id: idDevis(d), code: str(d.code), affaire: cle(d.progbat_business_id), libelle: texteDevis(d.objet),
      affaireLibelle: str(d.affaire_libelle), montant_ht: nombre(d.montant_ht), signeLe: dateSignature(d), nature: str(d.nature),
      motif: r.motif,
    };
    if (!r.chantierId) { nonRattaches.push({ ...resume, ambigu: r.ambigu }); return; }
    if (devisFinis.has(String(r.chantierId))) {
      devisFinis.get(String(r.chantierId)).push({ id: idDevis(d), code: str(d.code), affaire: cle(d.progbat_business_id), libelle: texteDevis(d.objet), montant_ht: nombre(d.montant_ht), avenant: str(d.nature) === "avenant" });
    }
    if (!idsTableau.has(r.chantierId)) {
      const c = chParId.get(r.chantierId);
      horsTableau.push({ ...resume, chantierId: r.chantierId, chantierNom: str(c?.nom) || r.chantierId, raison: raisonHorsTableau(c) });
      return;
    }
    const affaire = cle(d.progbat_business_id);
    if (affaire && AFFAIRES_BASE_INTERVENANTE.map(String).includes(affaire)) baseRequise.add(r.chantierId);
    devisTableau.push({
      id: idDevis(d), chantier_id: r.chantierId, code: str(d.code), affaire,
      libelle: texteDevis(d.objet), montant_ht: nombre(d.montant_ht), avenant: str(d.nature) === "avenant",
      motifNature: str(d.nature_motif) || null, motifRattachement: r.motif, regleRattachement: r.regle,
    });
  });
  const parDate = (a, b) => String(b.signeLe || "").localeCompare(String(a.signeLe || "")) || String(a.code).localeCompare(String(b.code));
  nonRattaches.sort(parDate);
  horsTableau.sort(parDate);

  const ops = (operations || []).filter((o) => o?.id != null).map((o, i) => ({ id: o.id, nom: str(o.nom) || String(o.id), ordre: o.ordre ?? i }));
  const chantiersCalcul = auTableau.map((c, i) => {
    const l = litigeDe.get(String(c.id));
    const f = fins.get(String(c.id));
    return {
      id: c.id, nom: str(c.nom) || String(c.id), operation_id: c.operation_id ?? null, ordre: c.ordre ?? i,
      ...(l ? { litige: true, noteLitige: noteLitige(l) + (estChantierActif(c) ? "" : ` (statut actuel : ${str(c.statut) || "inconnu"})`) } : {}),
      ...(!l && f?.date && f.date <= date ? { termineLe: f.date } : {}),
    };
  });
  // Liste « Chantiers finis », dans l'ordre des dates de fin (inconnues à la fin).
  const finis = finisIds.map((id) => {
    const c = chParId.get(id); const f = fins.get(id);
    return { chantierId: id, nom: str(c?.nom) || id, operationId: c?.operation_id ?? null, dateFin: f.date, motifDateFin: f.motif, sourceDateFin: f.source,
      dansPeriode: !!(f.date && debut && f.date > debut), devis: devisFinis.get(id) || [] };
  }).sort((a, b) => (a.dateFin ? 0 : 1) - (b.dateFin ? 0 : 1) || String(b.dateFin || "").localeCompare(String(a.dateFin || "")) || String(a.nom).localeCompare(String(b.nom), "fr"));
  return {
    chantiers: chantiersCalcul, operations: ops, devis: devisTableau, baseRequise: [...baseRequise],
    nonRattaches, horsTableau, rattachements,
    chantiersFinis: lignesChantiersFinis(finis), nbChantiersFinis: finis.length,
    nbLitiges: litigeDe.size,
  };
}

/** Texte court d'une date de situation (« 30/11/2026 »). */
export const dateSituationFr = (d) => (d ? dateFr(d) : "");

/**
 * Tâche 5c — bases recalées enregistrées (table situations_avancement_bases)
 * → entrées basesRecalees et baseRequise de calculerSituationAvancement.
 *
 *   - une base avec un avancement = base recalée (cle_ligne, sinon devis
 *     ProGBat, sinon chantier ; fractions) ;
 *   - une base enregistrée avec un avancement vide = base ATTENDUE, pas encore
 *     reprise : sa clé part dans baseRequise (« base intervenante à reprendre »,
 *     jamais un chiffre) ;
 *   - aucune base enregistrée (ou lecture impossible) : baseRequise par défaut
 *     (chantiers de l'affaire 61, Briollay, calculés par preparerSituation).
 *
 * @param {Array} lignes            lignes de situations_avancement_bases
 * @param {Array} baseRequiseDefaut preparerSituation().baseRequise
 * → { basesRecalees, baseRequise, nbBases, nbAttendues }
 */
export function basesPourCalcul(lignes = [], baseRequiseDefaut = []) {
  const valides = (lignes || []).filter((b) => b && str(b.date_base));
  if (valides.length === 0) return { basesRecalees: [], baseRequise: [...(baseRequiseDefaut || [])].map(String), nbBases: 0, nbAttendues: 0 };
  const cleDe = (b) => (str(b.cle_ligne) ? str(b.cle_ligne)
    : b.progbat_quote_id != null && str(b.progbat_quote_id) ? `devis:${str(b.progbat_quote_id)}`
      : str(b.chantier_id) ? `chantier:${str(b.chantier_id)}` : null);
  const basesRecalees = [];
  const baseRequise = [];
  valides.forEach((b) => {
    const cle = cleDe(b);
    if (!cle) return;
    const avancement = nombre(b.avancement);
    // Base attendue : le module reconnaît la clé de ligne, l'id de devis ou
    // l'id de chantier (une base par chantier vaut pour toutes ses lignes).
    if (avancement == null) { baseRequise.push(!str(b.cle_ligne) && b.progbat_quote_id == null ? str(b.chantier_id) : cle); return; }
    basesRecalees.push({ cle, date_base: str(b.date_base).slice(0, 10), avancement,
      pct_facture: nombre(b.pct_facture), pct_acompte: nombre(b.pct_acompte), libelle: str(b.libelle) || null });
  });
  return { basesRecalees, baseRequise, nbBases: basesRecalees.length, nbAttendues: baseRequise.length };
}
