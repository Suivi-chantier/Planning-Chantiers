// ─────────────────────────────────────────────────────────────────────────────
// pctFactureChantier — LE % facturé d'un chantier à une date (projet « Tableau
// d'avancement des situations », tâche 6a ;
// docs/projets/tableau-avancement-situations.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données déjà chargées et la date arrivent en paramètre. Façade front :
// pctFactureChantier.js.
//
// Remplace, pour le relevé journalier (situation à facturer), le Bilan semaine
// et le diagramme financier (courbe des recettes), la lecture du % facturé
// dans l'ancien bloc saisi à la main `planning_config.etats_financiers`
// (rapproché par NOM de chantier, arrêté au 31/05/26). Le bloc reste en base,
// en historique ; il n'est plus lu pour ce chiffre.
//
// MÊME CHIFFRE = MÊME SERVICE. Aucune formule nouvelle : le % facturé de
// chaque devis est la COLONNE O du tableau d'avancement, obtenue en appelant
// calculerSituationAvancement (situationAvancement.mjs) sur le seul chantier
// demandé, avec les mêmes devis (rattachement de situationAvancementDonnees),
// les mêmes factures ProGBat et les mêmes bases recalées (Briollay) :
//   O = (montant d'avancement de la dernière situation ProGBat émise au plus
//        tard à la date + avoirs) ÷ montant HT du devis.
// Le chantier agrège ses devis (principal + avenants) en les PONDÉRANT PAR
// LEUR MONTANT : % facturé = Σ (O × C) ÷ Σ C = Σ facturé ÷ Σ des devis.
// Un avenant de 800 € pèse donc 800 € et non autant que le devis principal.
//
// Le lien se fait par IDENTIFIANT de chantier (devis rattaché au chantier),
// plus par nom.
//
// SOURCE RETENUE : calcul ProGBat EN DIRECT à la date demandée (comme la
// colonne O d'un brouillon), pas la dernière situation validée. Raisons :
//   - les lecteurs sont datés au jour (relevé journalier, Bilan semaine) ou au
//     mois (diagramme) ; une situation validée n'existe qu'au 15 et en fin de
//     mois, et seulement depuis le 31/10/26 ;
//   - le facturé change quand une facture ProGBat est émise, pas quand une
//     situation est validée : un chiffre figé redeviendrait vite périmé
//     (le défaut de l'ancien bloc, arrêté au 31/05/26) ;
//   - les situations importées gardent les chiffres de l'intervenante
//     (Kathleen : % facturé calculé sur l'opération entière) : relire le
//     figé redonnerait un chiffre différent de la colonne O du jour.
// La base recalée (Briollay) est prise en compte comme dans le tableau.
//
// UNE IMPOSSIBILITÉ RESTE VISIBLE : chantier sans devis lié, devis sans
// montant, base intervenante à reprendre, date antérieure à la base :
// « % facturé inconnu » avec la raison, jamais 0.
// ─────────────────────────────────────────────────────────────────────────────

import { eur } from "../chantierFinance.mjs";
import { calculerSituationAvancement, ETAT_VALEUR } from "./situationAvancement.mjs";
import { rattacherDevis, devisSigneALaDate, texteDevis, AFFAIRES_BASE_INTERVENANTE, basesPourCalcul } from "./situationAvancementDonnees.mjs";

const str = (v) => (v == null ? "" : String(v).trim());
const cle = (v) => (v == null || v === "" ? null : String(v));
const nombre = (v) => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const jour = (d) => (d ? String(d).slice(0, 10) : null);
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const pctFr = (f) => `${(f * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
const dateValide = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));

/** Libellé court affiché quand le % facturé ne peut pas être calculé. */
export const MOTIF_PCT_FACTURE_INCONNU = "% facturé inconnu";

/** Texte de la source, commun à tous les écrans (survol). */
export const SOURCE_PCT_FACTURE =
  "Situations ProGBat émises (colonne O du tableau d'avancement), par devis rattaché au chantier, pondérées par le montant des devis";

/**
 * Prépare la source une fois pour toutes les dates et tous les chantiers.
 *
 * @param {Array} devis      lignes progbat_devis (toutes : seuls les devis signés comptent)
 * @param {Array} chantiers  chantiers (archivés compris) : id, nom, operation_id, statut,
 *                           archive_le, progbat_yard_id, progbat_business_id
 * @param {Array} factures   lignes chantier_factures_client source « progbat »
 * @param {Array} bases      lignes situations_avancement_bases (cle_ligne, progbat_quote_id,
 *                           chantier_id, date_base, avancement, pct_facture, pct_acompte, libelle)
 */
export function preparerSourcePctFacture({ devis = [], chantiers = [], factures = [], bases = [] } = {}) {
  const rattachements = rattacherDevis({ devis, chantiers, factures });
  const devisParChantier = new Map();
  rattachements.forEach((r) => {
    if (!r.chantierId) return;
    const d = r.devis;
    const k = String(r.chantierId);
    if (!devisParChantier.has(k)) devisParChantier.set(k, []);
    devisParChantier.get(k).push({
      brut: d,
      entree: {
        id: cle(d.progbat_quote_id ?? d.id), chantier_id: k, code: str(d.code), affaire: cle(d.progbat_business_id),
        libelle: texteDevis(d.objet), montant_ht: nombre(d.montant_ht), avenant: str(d.nature) === "avenant",
      },
    });
  });
  const chantiersParId = new Map((chantiers || []).filter((c) => c?.id != null).map((c) => [String(c.id), c]));
  // Bases recalées : MÊME lecture que le tableau (basesPourCalcul, tâche 5c) ;
  // par défaut, les chantiers qui reçoivent un devis de l'affaire 61 (Briollay)
  // exigent une base (« base intervenante à reprendre » sans elle).
  const defaut = [...devisParChantier.entries()]
    .filter(([, l]) => l.some((x) => x.entree.affaire && AFFAIRES_BASE_INTERVENANTE.map(String).includes(x.entree.affaire)))
    .map(([k]) => k);
  const { basesRecalees, baseRequise } = basesPourCalcul(bases || [], defaut);
  return { devisParChantier, chantiersParId, factures: factures || [], basesRecalees, baseRequise: new Set(baseRequise.map(String)) };
}

// Bases recalées d'un chantier : clé de ligne « devis:n » ou « chantier:id ».
const basesDe = (prep, chantierId, idsDevis) => (prep.basesRecalees || []).filter((b) =>
  b.cle === `chantier:${chantierId}` || [...idsDevis].some((q) => b.cle === `devis:${q}`));

const inconnu = (code, motif, source, extra = {}) => ({
  valeur: null, etat: ETAT_VALEUR.INCONNUE, code, motif: `${MOTIF_PCT_FACTURE_INCONNU} : ${motif}`,
  source: source || `${MOTIF_PCT_FACTURE_INCONNU} : ${motif}.`, facture: null, montantDevis: null, devis: [], ...extra,
});

/**
 * % facturé d'un chantier à une date (fin de journée).
 * → { valeur (fraction 0-1 | null), etat, code, motif, source (texte du survol),
 *     facture (€ | null), montantDevis (€ | null), devis: [{ id, code, avenant, montant, pct, source }] }
 */
export function pctFactureChantier(sourcePrep, chantierId, date, { inputs = null, journal = [] } = {}) {
  const d = jour(date);
  if (!dateValide(d)) throw new Error("pctFactureChantier : date AAAA-MM-JJ obligatoire");
  const id = cle(chantierId);
  const prep = sourcePrep || { devisParChantier: new Map(), chantiersParId: new Map(), factures: [], basesRecalees: [] };
  const tous = (id && prep.devisParChantier.get(id)) || [];
  const signes = tous.filter((x) => devisSigneALaDate(x.brut, d));
  if (!signes.length) {
    return inconnu("pas_de_devis_lie",
      tous.length ? `aucun devis signé au ${dateFr(d)}` : "pas de devis ProGBat lié",
      tous.length
        ? `${MOTIF_PCT_FACTURE_INCONNU} : les devis ProGBat liés à ce chantier sont signés après le ${dateFr(d)}.`
        : `${MOTIF_PCT_FACTURE_INCONNU} : aucun devis ProGBat signé n'est rattaché à ce chantier (rattachement : voir « Avancement de chantier », devis non rattachés).`);
  }
  const devis = signes.map((x) => x.entree);
  const idsDevis = new Set(devis.map((x) => String(x.id)));
  const bases = basesDe(prep, id, idsDevis);
  const posterieure = bases.find((b) => d < b.date_base);
  if (posterieure) {
    return inconnu("avant_base", `base intervenante au ${dateFr(posterieure.date_base)}`,
      `${MOTIF_PCT_FACTURE_INCONNU} : ce chantier part de la base de l'intervenante au ${dateFr(posterieure.date_base)} ; avant cette date, l'appli ne sait pas ce qui était facturé.`);
  }
  const requises = prep.baseRequise || new Set();
  const baseRequise = [id, ...idsDevis, ...[...idsDevis].map((q) => `devis:${q}`), `chantier:${id}`].filter((k) => requises.has(k));
  const ch = prep.chantiersParId.get(id);
  const res = calculerSituationAvancement({
    dateSituation: d,
    chantiers: [{ id, nom: str(ch?.nom) || id, operation_id: null, ordre: 0 }],
    devis, facturesProgbat: prep.factures.filter((f) => f?.progbat_quote_id != null && idsDevis.has(String(f.progbat_quote_id))),
    basesRecalees: bases, baseRequise,
    // Avancement (colonne E) : seulement si les entrées du chantier sont
    // données (base recalée). Sans la fonction de % facturé, pour ne pas
    // relancer ce calcul depuis le relevé de la date.
    ...(inputs ? { financeParChantier: { [id]: { ...inputs, pctFactureALaDate: undefined } }, journalParChantier: { [id]: journal || [] } } : {}),
  });
  const lignes = res.groupes.flatMap((g) => g.lignes);
  // Chantier à base recalée (Briollay) : la situation à facturer prend
  // l'avancement du tableau (colonne E : base intervenante + points gagnés),
  // même chiffre et même explication que le tableau d'avancement.
  const ligneBase = lignes.find((l) => l.base);
  const avancementBase = !ligneBase ? null
    : !inputs ? { valeur: null, source: "Avancement du tableau d'avancement (base intervenante) non calculé : entrées du chantier absentes." }
      : { valeur: ligneBase.cellules.E.etat === ETAT_VALEUR.CONNUE ? ligneBase.cellules.E.valeur : null,
        source: `Avancement du tableau d'avancement : ${ligneBase.cellules.E.source || ligneBase.cellules.E.motif || ""}` };
  const detail = lignes.map((l) => {
    const dv = devis.find((x) => String(x.id) === String(l.devisId)) || {};
    return { id: l.devisId, code: dv.code || null, avenant: l.avenant, montant: l.cellules.C.valeur,
      pct: l.cellules.O.etat === ETAT_VALEUR.CONNUE ? l.cellules.O.valeur : null,
      motif: l.cellules.O.motif || null, source: l.cellules.O.source || "" };
  });
  // Un avenant en moins-value (montant négatif) compte avec son signe : le
  // marché du chantier est la somme nette de ses devis, comme la colonne C.
  const manquants = detail.filter((x) => x.pct == null || x.montant == null);
  const lignesSource = detail.map((x) => `devis ${x.code || x.id}${x.avenant ? " (avenant)" : ""} : ${x.source}`);
  if (manquants.length) {
    const m = manquants[0];
    return inconnu("devis_incalculable", m.motif || "devis sans montant",
      `${MOTIF_PCT_FACTURE_INCONNU} au ${dateFr(d)} : ${manquants.map((x) => `devis ${x.code || x.id} — ${x.motif || "montant absent"}`).join(" ; ")}.`,
      { devis: detail, avancementBase });
  }
  const montantDevis = detail.reduce((s, x) => s + x.montant, 0);
  const facture = detail.reduce((s, x) => s + x.pct * x.montant, 0);
  if (!(montantDevis > 0)) {
    return inconnu("marche_nul", "total des devis nul ou négatif",
      `${MOTIF_PCT_FACTURE_INCONNU} au ${dateFr(d)} : le total des devis du chantier vaut ${eur(montantDevis)}, on ne peut pas diviser. ${lignesSource.join(" ")}`,
      { devis: detail, avancementBase });
  }
  const valeur = facture / montantDevis;
  const entete = detail.length > 1
    ? `% facturé au ${dateFr(d)} : ${eur(facture)} facturés ÷ ${eur(montantDevis)} de devis (${detail.length} devis, pondérés par leur montant) = ${pctFr(valeur)}.`
    : `% facturé au ${dateFr(d)} : ${eur(facture)} facturés ÷ ${eur(montantDevis)} de devis = ${pctFr(valeur)}.`;
  return {
    valeur, etat: ETAT_VALEUR.CONNUE, code: null, motif: null,
    source: `${entete} ${SOURCE_PCT_FACTURE}. ${lignesSource.join(" ")}`,
    facture, montantDevis, devis: detail, avancementBase,
  };
}

/**
 * Entrées de computeChantierFinance : { pctFacture (fraction | null), pctFactureSource (texte),
 * avancementSituation? ({ pct (0-100 | null), source }) — seulement pour un chantier à base recalée }.
 * `contexte` = { inputs (entrées du chantier), journal (avancement_journal) } : nécessaire pour
 * l'avancement d'un chantier à base recalée.
 */
export function entreesPctFacture(sourcePrep, chantierId, date, contexte = {}) {
  const r = pctFactureChantier(sourcePrep, chantierId, date, contexte);
  return { pctFacture: r.etat === ETAT_VALEUR.CONNUE ? r.valeur : null, pctFactureSource: r.source, pctFactureMotif: r.motif,
    ...(r.avancementBase ? { avancementSituation: { pct: r.avancementBase.valeur == null ? null : r.avancementBase.valeur * 100, source: r.avancementBase.source } } : {}) };
}

/** Chantiers qui ont une base recalée (leur journal d'avancement est à charger). */
export function chantiersABase(sourcePrep) {
  const ids = [];
  (sourcePrep?.devisParChantier || new Map()).forEach((l, k) => {
    if (basesDe(sourcePrep, k, new Set(l.map((x) => String(x.entree.id)))).length) ids.push(k);
  });
  return ids;
}

const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const labelMois = (m) => { const [a, mm] = m.split("-"); return `${MOIS_FR[parseInt(mm, 10) - 1]} ${a}`; };
const finDeMois = (m) => { const [a, mm] = m.split("-").map(Number); return `${m}-${String(new Date(Date.UTC(a, mm, 0)).getUTCDate()).padStart(2, "0")}`; };

/**
 * Courbe des recettes (facturé cumulé, €) d'un chantier, mois par mois, du
 * mois de la première facture ProGBat de ses devis jusqu'au mois de `jusquau`
 * (le dernier point est arrêté à `jusquau`). Même forme que l'ancienne série
 * des États financiers : { renseigne, points: [{ mois, label, periodLabel, cumul, nbLignes }], raison? }.
 */
export function serieRecettesChantier(sourcePrep, chantierId, { jusquau } = {}) {
  const fin = jour(jusquau);
  if (!dateValide(fin)) throw new Error("serieRecettesChantier : jusquau AAAA-MM-JJ obligatoire");
  const id = cle(chantierId);
  const tous = (id && sourcePrep?.devisParChantier.get(id)) || [];
  if (!tous.length) {
    return { renseigne: false, points: [], source: SOURCE_PCT_FACTURE,
      raison: `${MOTIF_PCT_FACTURE_INCONNU} : aucun devis ProGBat signé n'est rattaché à ce chantier.` };
  }
  const ids = new Set(tous.map((x) => String(x.entree.id)));
  const dates = (sourcePrep.factures || []).filter((f) => f?.progbat_quote_id != null && ids.has(String(f.progbat_quote_id)))
    .map((f) => jour(f.date_facture) || jour(f.progbat_document_date)).filter((x) => dateValide(x) && x <= fin).sort();
  const bases = basesDe(sourcePrep, id, ids);
  // Avec une base intervenante, la courbe commence à la date de base (avant,
  // l'appli ne sait pas ce qui était facturé) ; sinon à la première facture.
  const debut = bases.length ? bases.map((b) => b.date_base).sort().at(-1) : dates[0];
  if (!debut) {
    return { renseigne: false, points: [], source: SOURCE_PCT_FACTURE,
      raison: `Aucune situation ProGBat émise au ${dateFr(fin)} sur les devis de ce chantier.` };
  }
  const points = [];
  const inconnus = [];
  for (let m = debut.slice(0, 7); m <= fin.slice(0, 7);) {
    const d = finDeMois(m) < fin ? finDeMois(m) : fin;
    const r = pctFactureChantier(sourcePrep, id, d);
    if (r.etat === ETAT_VALEUR.CONNUE) {
      points.push({ mois: m, label: labelMois(m), periodLabel: dateFr(d), cumul: r.facture, nbLignes: r.devis.length, source: r.source });
    } else {
      inconnus.push({ mois: m, motif: r.motif });
    }
    const [a, mm] = m.split("-").map(Number);
    m = mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, "0")}`;
  }
  return points.length
    ? { renseigne: true, points, nbLignes: tous.length, moisInconnus: inconnus, source: SOURCE_PCT_FACTURE }
    : { renseigne: false, points: [], source: SOURCE_PCT_FACTURE, raison: inconnus[0]?.motif || MOTIF_PCT_FACTURE_INCONNU };
}
