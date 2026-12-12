// ─────────────────────────────────────────────────────────────────────────────
// controlesSituation — contrôles « À vérifier avant la réunion » du tableau
// d'avancement des situations (projet « Tableau d'avancement des situations »,
// tâche 2 ; docs/projets/tableau-avancement-situations.md, étape 2).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. La
// sortie du calcul (situationAvancement.mjs), la préparation
// (situationAvancementDonnees.mjs) et les états des chantiers à deux dates
// (etatChantierALaDate, le chemin du relevé journalier) arrivent en paramètre.
// Façade front : controlesSituation.js.
//
// AUCUNE FORMULE NOUVELLE. Seuils et formules repris tels quels :
//   - dérive : ratioDerive (mesPhasesV1.mjs, « formule des lots de
//     chantierFinance ») = (heures réelles ÷ heures prévues) ÷ avancement,
//     alerte au-delà de SEUIL_RATIO_DERIVE (chantierFinance.mjs) ; heures
//     attendues = heures prévues × avancement (chantierFinance, lots) ;
//   - écart devis / phasage : ecartVenduDepasseSeuil (chantierFinance.mjs,
//     SEUIL_ECART_VENDU_PCT % du devis ou SEUIL_ECART_VENDU_EUR €) ;
//   - avancement, heures, % facturé, provision : les cases du tableau.
//
// UNE IMPOSSIBILITÉ RESTE VISIBLE. Chaque contrôle rend son statut : « fait »
// (avec le nombre d'alertes, éventuellement 0) ou « impossible » avec la
// raison (ex. « pas de situation précédente validée pour comparer »), et le
// nombre de chantiers qu'il n'a pas pu contrôler. Jamais un faux « rien à
// signaler ».
//
// Chaque alerte : { id, type, niveau ("a_verifier" | "information"), message,
// cle (clé de la ligne du tableau, ou null), cible ("ligne" |
// "devis_non_rattaches" | "devis_hors_tableau" | null), chantierId }.
// Les alertes déjà produites par le calcul (factures non comptées, base
// recalée) sont reprises dans les mêmes types, sans doublon.
//
// Tâche 3c — VALEURS FORCÉES ET LIGNES MANUELLES (aucune fausse alerte) :
//   - une ligne saisie à la main (chantier hors application) ne passe pas par
//     les contrôles « chantier » (avancement inconnu, heures, dérive, devis) :
//     l'application n'en sait rien d'autre que ce qui est saisi ; seuls les
//     contrôles de ligne (avancement en baisse, facturé au-delà) s'appliquent,
//     sur les valeurs saisies ;
//   - une case forcée remplace la valeur calculée dans les contrôles : E forcé
//     → pas d'« avancement inconnu », dérive calculée sur E (et K, L) forcés,
//     « heures sans avancement » non contrôlé (l'avancement n'est plus celui
//     du journal) ; C forcé → écart devis / phasage sur C forcé ;
//   - chaque case forcée est rappelée (information), avec la valeur calculée.
// ─────────────────────────────────────────────────────────────────────────────

import { SEUIL_RATIO_DERIVE, SEUIL_ECART_VENDU_PCT, SEUIL_ECART_VENDU_EUR, ecartVenduDepasseSeuil } from "../chantierFinance.mjs";
import { ratioDerive } from "./mesPhasesV1.mjs";
import { estChantierHorsExploitation, estChantierArchive, statutDuChantier, STATUT_PERDU } from "./chantierActif.mjs";
import { ETAT_VALEUR, CODE_MOTIF } from "./situationAvancement.mjs";

export const NIVEAU_ALERTE = Object.freeze({ A_VERIFIER: "a_verifier", INFORMATION: "information" });

export const TYPE_CONTROLE = Object.freeze({
  HEURES_SANS_AVANCEMENT: "heures_sans_avancement",
  AVANCEMENT_EN_BAISSE: "avancement_en_baisse",
  DERIVE_HEURES: "derive_heures",
  ECART_DEVIS_PHASAGE: "ecart_devis_phasage",
  AVANCEMENT_INCONNU: "avancement_inconnu",
  DEVIS_ABSENT_TABLEAU: "devis_absent_tableau",
  FACTURE_NON_RATTACHEE: "facture_non_rattachee",
  FACTURE_AU_DELA: "facture_au_dela_avancement",
  BASE_POINTS_EN_BAISSE: "base_points_en_baisse",
  VALEUR_FORCEE: "valeur_forcee",
});

/** Les contrôles, dans l'ordre d'affichage, avec leur règle en clair. */
export const CONTROLES = Object.freeze([
  { type: TYPE_CONTROLE.HEURES_SANS_AVANCEMENT, libelle: "Heures pointées sans avancement",
    regle: "Des heures ont été pointées sur le chantier pendant la période, mais son avancement (journal d'avancement) n'a pas bougé." },
  { type: TYPE_CONTROLE.AVANCEMENT_EN_BAISSE, libelle: "Avancement en baisse",
    regle: "L'avancement à la date est inférieur à celui de la situation précédente validée." },
  { type: TYPE_CONTROLE.DERIVE_HEURES, libelle: "Heures au-delà de l'attendu",
    regle: `Heures réelles au-delà des heures attendues pour l'avancement (heures prévues × avancement) : ratio de dérive supérieur à ×${SEUIL_RATIO_DERIVE.toFixed(2).replace(".", ",")}, le seuil de dérive de l'application.` },
  { type: TYPE_CONTROLE.ECART_DEVIS_PHASAGE, libelle: "Devis ProGBat ≠ prix vendu du phasage",
    regle: `Montant des devis ProGBat du chantier différent du prix vendu du phasage de plus de ${SEUIL_ECART_VENDU_PCT} % ou de plus de ${SEUIL_ECART_VENDU_EUR} € (seuils de l'application).` },
  { type: TYPE_CONTROLE.AVANCEMENT_INCONNU, libelle: "Avancement inconnu à la date",
    regle: "L'application ne peut pas donner l'avancement à la date (journal d'avancement commencé après, pas de phasage chiffré, base à reprendre)." },
  { type: TYPE_CONTROLE.DEVIS_ABSENT_TABLEAU, libelle: "Devis signé absent du tableau",
    regle: "Chantier en cours ou planifié sans devis signé lié ; devis signés que l'application ne sait pas rattacher à un chantier ; devis signé sur un chantier « à l'étude » ou « perdu »." },
  { type: TYPE_CONTROLE.FACTURE_NON_RATTACHEE, libelle: "Facture ProGBat non comptée",
    regle: "Document ProGBat émis au plus tard à la date qui n'est rattaché à aucun chantier, à aucun devis, ou à un devis absent du tableau : il n'entre dans aucun % facturé." },
  { type: TYPE_CONTROLE.FACTURE_AU_DELA, libelle: "Facturé au-delà de l'avancement",
    regle: "% facturé supérieur à l'avancement : provision négative (facturé d'avance). Pour information." },
  { type: TYPE_CONTROLE.BASE_POINTS_EN_BAISSE, libelle: "Briollay : points en baisse depuis la base",
    regle: "Chantier parti des chiffres de l'intervenante : les points d'avancement de l'application baissent depuis la date de base (l'avancement n'est pas baissé tout seul)." },
  { type: TYPE_CONTROLE.VALEUR_FORCEE, libelle: "Valeurs forcées à la main",
    regle: "Case dont la valeur calculée par l'application a été remplacée à la main, avec un motif (information) ; valeur forcée posée sur une ligne qui n'est plus dans le tableau (à vérifier). Les lignes saisies à la main ne passent pas par les contrôles des chantiers de l'application." },
]);

export const MENTION_PAS_DE_PRECEDENTE = "pas de situation précédente pour comparer";

// ── Petits outils ───────────────────────────────────────────────────────────
const jour = (d) => (d ? String(d).slice(0, 10) : null);
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const pctFr = (f) => `${(f * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
const heuresFr = (h) => `${h.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h`;
const eurCents = (n) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const str = (v) => (v == null ? "" : String(v).trim());
const estConnue = (v) => v?.etat === ETAT_VALEUR.CONNUE;
const EPS = 1e-9;
const pad = (n) => String(n).padStart(2, "0");
const NATURE = { C: "eur", F: "eur", I: "eur", Q: "eur", K: "h", L: "h", M: "h", N: "ratio", A: "texte", B: "texte" };
const valeurCourte = (col, v) => {
  if (typeof v !== "number") return String(v);
  switch (NATURE[col]) {
    case "eur": return eurCents(v);
    case "h": return heuresFr(v);
    case "ratio": return v.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
    default: return pctFr(v);
  }
};

/**
 * Début de la période contrôlée : la date de la situation précédente validée,
 * sinon la date de situation calendaire précédente (le 15 → dernier jour du
 * mois précédent ; le dernier jour → le 15 du même mois).
 */
export function dateDebutPeriode(dateSituation, situationPrecedente = null) {
  const prec = jour(situationPrecedente?.date);
  if (prec) return prec;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(dateSituation).slice(0, 10));
  if (!m) return null;
  const a = Number(m[1]); const mo = Number(m[2]); const j = Number(m[3]);
  if (j > 15) return `${m[1]}-${m[2]}-15`;
  const pa = mo === 1 ? a - 1 : a; const pm = mo === 1 ? 12 : mo - 1;
  return `${pa}-${pad(pm)}-${pad(new Date(Date.UTC(pa, pm, 0)).getUTCDate())}`;
}

const ORDRE_TYPES = CONTROLES.map((c) => c.type);
const ORDRE_NIVEAUX = [NIVEAU_ALERTE.A_VERIFIER, NIVEAU_ALERTE.INFORMATION];

/**
 * Les contrôles d'une situation.
 *
 * @param {Object} situation        sortie de calculerSituationAvancement
 * @param {Object} preparation      sortie de preparerSituation : { nonRattaches, horsTableau }
 * @param {Object} etatsParChantier chantierId → { debut, fin } : etatChantierALaDate au début de la
 *                                  période et à la date (avancement de l'APPLICATION, heures, vendu)
 * @param {Array}  chantiers        tous les chantiers (id, nom, statut, archive_le) — pour « en cours ou planifié »
 * @param {Array}  factures         lignes chantier_factures_client source « progbat » (toutes)
 * @param {Object} situationPrecedente  dernière situation validée { date, lignes } | null
 * @param {string} debutPeriode     "AAAA-MM-JJ" (par défaut dateDebutPeriode)
 * → { date, debutPeriode, alertes, controles, mentions, nbAVerifier, nbInformation }
 */
export function controlerSituation({
  situation, preparation = {}, etatsParChantier = {}, chantiers = [], factures = [],
  situationPrecedente = null, debutPeriode = null,
} = {}) {
  if (!situation?.date) throw new Error("controlerSituation : sortie du calcul obligatoire");
  const date = situation.date;
  const debut = debutPeriode || dateDebutPeriode(date, situationPrecedente);
  const lignes = (situation.groupes || []).flatMap((g) => g.lignes || []);
  const alertes = [];
  const vues = new Set();
  const nonControles = {}; // type → [motifs]
  const noter = (type, texte) => { (nonControles[type] ||= []).push(texte); };
  const ajouter = (a) => {
    const id = `${a.type}|${a.cle ?? a.cible ?? ""}|${a.message}`;
    if (vues.has(id)) return;
    vues.add(id);
    alertes.push({ cible: a.cle ? "ligne" : null, chantierId: null, ...a, id });
  };

  // Lignes par chantier : la première (devis principal, sinon la seule) porte
  // les alertes « chantier ».
  const parChantier = new Map();
  lignes.filter((l) => !l.saisieManuelle).forEach((l) => {
    const k = String(l.chantierId);
    if (!parChantier.has(k)) parChantier.set(k, []);
    parChantier.get(k).push(l);
  });
  const lignePrincipale = (id) => {
    const ls = parChantier.get(String(id)) || [];
    return ls.find((l) => !l.avenant) || ls[0] || null;
  };

  parChantier.forEach((ls, chantierId) => {
    const l0 = lignePrincipale(chantierId);
    const nom = l0.chantierNom;
    const etats = etatsParChantier?.[chantierId] || etatsParChantier?.[l0.chantierId] || null;
    const fin = etats?.fin || null;
    const deb = etats?.debut || null;
    const E = l0.cellules.E;
    const forcee = (col) => (l0.forcees || []).some((f) => f.colonne === col);
    const valeurForcee = (col) => (forcee(col) && estConnue(l0.cellules[col]) ? { ...l0.cellules[col] } : null);

    // ── Avancement inconnu à la date ──
    if (!estConnue(E)) {
      if (E?.code === CODE_MOTIF.BASE_A_REPRENDRE) {
        ajouter({ type: TYPE_CONTROLE.AVANCEMENT_INCONNU, niveau: NIVEAU_ALERTE.INFORMATION, cle: l0.cle, chantierId: l0.chantierId,
          message: `${nom} : base intervenante à reprendre — avancement, % facturé et provision non calculés tant que les chiffres de l'intervenante ne sont pas repris.` });
      } else {
        ajouter({ type: TYPE_CONTROLE.AVANCEMENT_INCONNU, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: l0.cle, chantierId: l0.chantierId,
          message: `${nom} : avancement inconnu au ${dateFr(date)} (${E?.motif || "inconnu"}). ${E?.source && E.source !== E.motif ? E.source : ""}`.trim() });
      }
    }

    // ── Heures pointées dans la période, avancement inchangé (appli) ──
    const avF = valeurForcee("E") || fin?.avancement; const avD = deb?.avancement;
    const hF = valeurForcee("K") || fin?.heuresReelles; const hD = deb?.heuresReelles;
    if (forcee("E") || forcee("K")) noter(TYPE_CONTROLE.HEURES_SANS_AVANCEMENT, `${nom} : valeur forcée à la main (${forcee("E") ? "E" : "K"}), le journal n'est plus la référence`);
    else if (!fin || !deb) noter(TYPE_CONTROLE.HEURES_SANS_AVANCEMENT, `${nom} : données de la période absentes`);
    else if (!estConnue(avF) || !estConnue(avD)) noter(TYPE_CONTROLE.HEURES_SANS_AVANCEMENT, `${nom} : avancement inconnu au ${dateFr(estConnue(avD) ? date : debut)}`);
    else if (!estConnue(hF) || !estConnue(hD)) noter(TYPE_CONTROLE.HEURES_SANS_AVANCEMENT, `${nom} : heures inconnues`);
    else {
      const h = hF.valeur - hD.valeur;
      if (h > EPS && Math.abs(avF.valeur - avD.valeur) < EPS) {
        ajouter({ type: TYPE_CONTROLE.HEURES_SANS_AVANCEMENT, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: l0.cle, chantierId: l0.chantierId,
          message: `${nom} : ${heuresFr(h)} pointées entre le ${dateFr(debut)} et le ${dateFr(date)}, mais l'avancement n'a pas bougé (${pctFr(avF.valeur)}). Journal d'avancement à mettre à jour ?` });
      }
    }

    // ── Dérive : heures réelles au-delà des heures attendues ──
    const L = valeurForcee("L") || fin?.heuresPrevues;
    if (!fin || !estConnue(avF) || !estConnue(hF)) noter(TYPE_CONTROLE.DERIVE_HEURES, `${nom} : avancement ou heures inconnus`);
    else if (!estConnue(L)) noter(TYPE_CONTROLE.DERIVE_HEURES, `${nom} : heures prévues absentes`);
    else {
      const r = ratioDerive(hF.valeur, L.valeur, avF.valeur * 100);
      if (r == null) noter(TYPE_CONTROLE.DERIVE_HEURES, `${nom} : avancement à 0 %`);
      else if (r > SEUIL_RATIO_DERIVE) {
        const attendues = L.valeur * avF.valeur;
        ajouter({ type: TYPE_CONTROLE.DERIVE_HEURES, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: l0.cle, chantierId: l0.chantierId,
          message: `${nom} : ${heuresFr(hF.valeur)} pointées pour ${pctFr(avF.valeur)} d'avancement, alors qu'on en attendait ${heuresFr(attendues)} (${heuresFr(L.valeur)} prévues × ${pctFr(avF.valeur)}) : dérive ×${r.toFixed(2).replace(".", ",")}, au-delà du seuil ×${SEUIL_RATIO_DERIVE.toFixed(2).replace(".", ",")}.` });
      }
    }

    // ── Devis ProGBat ≠ prix vendu du phasage ──
    const avecDevis = ls.filter((l) => l.devisId != null);
    const vendu = fin?.vendu;
    if (avecDevis.length === 0) noter(TYPE_CONTROLE.ECART_DEVIS_PHASAGE, `${nom} : pas de devis lié`);
    else if (!estConnue(vendu)) noter(TYPE_CONTROLE.ECART_DEVIS_PHASAGE, `${nom} : ${vendu?.motif || "pas de phasage"}`);
    else if (avecDevis.some((l) => !estConnue(l.cellules.C))) noter(TYPE_CONTROLE.ECART_DEVIS_PHASAGE, `${nom} : montant d'un devis absent`);
    else {
      const totalDevis = avecDevis.reduce((s, l) => s + l.cellules.C.valeur, 0);
      const ecart = vendu.valeur - totalDevis;
      if (ecartVenduDepasseSeuil(ecart, totalDevis)) {
        const detail = avecDevis.length > 1 ? ` (${avecDevis.length} devis : principal et avenants)` : "";
        ajouter({ type: TYPE_CONTROLE.ECART_DEVIS_PHASAGE, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: l0.cle, chantierId: l0.chantierId,
          message: `${nom} : devis ProGBat ${eurCents(totalDevis)}${detail}, prix vendu du phasage ${eurCents(vendu.valeur)} — écart de ${eurCents(Math.abs(ecart))}. Avenant oublié dans le phasage, ou ouvrage non chiffré ?` });
      }
    }

    // ── Chantier en cours ou planifié sans devis signé lié ──
    if (avecDevis.length === 0) {
      ajouter({ type: TYPE_CONTROLE.DEVIS_ABSENT_TABLEAU, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: l0.cle, chantierId: l0.chantierId,
        message: `${nom} : chantier en cours ou planifié sans devis signé lié — son devis est peut-être parmi les devis non rattachés (n° de chantier ou d'affaire ProGBat à renseigner sur le chantier).` });
    }
  });

  // ── Lignes : avancement en baisse, facturé au-delà de l'avancement ──
  const avecPrecedente = !!situationPrecedente;
  lignes.forEach((l) => {
    const { D, E, H, P, Q } = l.cellules;
    if (avecPrecedente) {
      if (estConnue(H) && H.valeur < -EPS) {
        ajouter({ type: TYPE_CONTROLE.AVANCEMENT_EN_BAISSE, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: l.cle, chantierId: l.chantierId,
          message: `${l.libelle} : avancement ${pctFr(E.valeur)} au ${dateFr(date)}, contre ${pctFr(D.valeur)} à la situation du ${dateFr(situationPrecedente.date)} (${(H.valeur * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} points).` });
      } else if (!estConnue(H)) noter(TYPE_CONTROLE.AVANCEMENT_EN_BAISSE, `${l.libelle} : ${H?.motif || "inconnu"}`);
    }
    if (estConnue(P) && P.valeur < -EPS) {
      ajouter({ type: TYPE_CONTROLE.FACTURE_AU_DELA, niveau: NIVEAU_ALERTE.INFORMATION, cle: l.cle, chantierId: l.chantierId,
        message: `${l.libelle} : facturé ${pctFr(l.cellules.O.valeur)} pour ${pctFr(E.valeur)} d'avancement — facturé d'avance de ${pctFr(-P.valeur)}${estConnue(Q) ? ` (${eurCents(Q.valeur)} de provision)` : ""}.` });
    }
  });

  // ── Valeurs forcées (information) ──
  [...lignes, ...(situation.litiges?.groupes || []).flatMap((g) => g.lignes || [])].forEach((l) => {
    (l.forcees || []).forEach((f) => {
      const c = l.cellules?.[f.colonne];
      const calc = f.valeurCalculee;
      const txt = (v) => (!v ? "inconnue" : v.etat === ETAT_VALEUR.CONNUE || v.etat === ETAT_VALEUR.PARTIELLE ? valeurCourte(f.colonne, v.valeur) : (v.motif || "inconnue"));
      ajouter({ type: TYPE_CONTROLE.VALEUR_FORCEE, niveau: NIVEAU_ALERTE.INFORMATION, cle: l.cle, chantierId: l.chantierId,
        message: `${l.libelle} : valeur forcée en ${f.colonne} (${txt(c)}${calc ? ` au lieu de ${txt(calc)} calculé` : ""}) — motif : « ${f.motif} ».` });
    });
  });

  // ── Devis signés non rattachés / sur un chantier à l'étude ──
  const nonRattaches = preparation?.nonRattaches || [];
  if (nonRattaches.length) {
    const total = nonRattaches.reduce((s, d) => s + (Number(d.montant_ht) || 0), 0);
    const sansMontant = nonRattaches.filter((d) => d.montant_ht == null).length;
    const ambigus = nonRattaches.filter((d) => d.ambigu).length;
    ajouter({ type: TYPE_CONTROLE.DEVIS_ABSENT_TABLEAU, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: null, cible: "devis_non_rattaches",
      message: `${nonRattaches.length} devis signé${nonRattaches.length > 1 ? "s" : ""} dans ProGBat au ${dateFr(date)} ne ${nonRattaches.length > 1 ? "sont" : "est"} rattaché${nonRattaches.length > 1 ? "s" : ""} à aucun chantier de l'application (${eurCents(total)} HT${sansMontant ? `, ${sansMontant} sans montant` : ""}${ambigus ? ` ; dont ${ambigus} ambigu${ambigus > 1 ? "s" : ""}` : ""}) : ${nonRattaches.length > 1 ? "ils ne sont" : "il n'est"} pas dans le tableau.` });
  }
  const chParId = new Map((chantiers || []).filter((c) => c?.id != null).map((c) => [String(c.id), c]));
  (preparation?.horsTableau || []).forEach((d) => {
    const c = chParId.get(String(d.chantierId));
    if (!c || estChantierArchive(c) || !estChantierHorsExploitation(c)) return;
    const statut = statutDuChantier(c);
    ajouter({ type: TYPE_CONTROLE.DEVIS_ABSENT_TABLEAU, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: null, cible: "devis_hors_tableau", chantierId: c.id,
      message: `Devis ${d.code || d.id}${d.affaire ? ` (affaire #${d.affaire})` : ""} signé${d.signeLe ? ` le ${dateFr(d.signeLe)}` : ""}, ${d.montant_ht != null ? `${eurCents(d.montant_ht)} HT` : "montant absent"}, mais le chantier « ${str(c.nom)} » est « ${statut === STATUT_PERDU ? "perdu" : "à l'étude"} » dans l'application : il n'est pas dans le tableau. Statut à mettre à jour ?` });
  });

  // ── Factures ProGBat non comptées ──
  // (a) sans chantier ; (b) alertes du calcul : sans devis, devis hors tableau.
  (factures || []).forEach((f) => {
    if (f?.chantier_id != null && f.chantier_id !== "") return;
    if (str(f?.source) && str(f.source) !== "progbat") return;
    const d = jour(f?.date_facture) || jour(f?.progbat_document_date);
    if (!d || d > date) return;
    const ht = Number(f.progbat_net_total ?? f.montant_ht);
    ajouter({ type: TYPE_CONTROLE.FACTURE_NON_RATTACHEE, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: null,
      message: `Document ProGBat ${str(f.numero) || str(f.progbat_bill_code) || f.progbat_bill_id || f.id} du ${dateFr(d)}${Number.isFinite(ht) ? ` (${eurCents(ht)} HT)` : ""} rattaché à aucun chantier : compté nulle part.` });
  });
  (situation.alertes || []).forEach((a) => {
    const l0 = a.cle ? lignes.find((l) => l.cle === a.cle) : a.chantierId != null ? lignePrincipale(a.chantierId) : null;
    const cle = l0?.cle || a.cle || null;
    const chantierId = l0?.chantierId ?? a.chantierId ?? null;
    const prefixe = l0 && !a.message.startsWith(l0.chantierNom) ? `${l0.chantierNom} : ` : "";
    if (a.code === "facture_sans_devis" || a.code === "facture_devis_hors_tableau") {
      ajouter({ type: TYPE_CONTROLE.FACTURE_NON_RATTACHEE, niveau: NIVEAU_ALERTE.A_VERIFIER, cle, chantierId, message: `${prefixe}${a.message}` });
    } else if (a.code === "base_points_en_baisse") {
      ajouter({ type: TYPE_CONTROLE.BASE_POINTS_EN_BAISSE, niveau: NIVEAU_ALERTE.A_VERIFIER, cle, chantierId, message: `${prefixe}${a.message}` });
    } else if (a.code === "forcage_sans_ligne") {
      ajouter({ type: TYPE_CONTROLE.VALEUR_FORCEE, niveau: NIVEAU_ALERTE.A_VERIFIER, cle: null, chantierId: null, message: a.message });
    } else if (a.code === "base_plafonnee") {
      ajouter({ type: TYPE_CONTROLE.BASE_POINTS_EN_BAISSE, niveau: NIVEAU_ALERTE.INFORMATION, cle, chantierId, message: `${prefixe}${a.message}` });
    } else {
      ajouter({ type: a.code || "autre", niveau: NIVEAU_ALERTE.A_VERIFIER, cle, chantierId, message: `${prefixe}${a.message}` });
    }
  });

  alertes.sort((a, b) => ORDRE_NIVEAUX.indexOf(a.niveau) - ORDRE_NIVEAUX.indexOf(b.niveau)
    || (ORDRE_TYPES.indexOf(a.type) + 1 || 99) - (ORDRE_TYPES.indexOf(b.type) + 1 || 99));

  // ── Ce qui a été contrôlé (et ce qui ne l'a pas pu) ──
  const basesRequises = lignes.filter((l) => l.baseRequise || l.base).length;
  const controles = CONTROLES.map((c) => {
    const nb = alertes.filter((a) => a.type === c.type).length;
    let statut = "fait"; let raison = null;
    if (c.type === TYPE_CONTROLE.AVANCEMENT_EN_BAISSE && !avecPrecedente) { statut = "impossible"; raison = MENTION_PAS_DE_PRECEDENTE; }
    if (c.type === TYPE_CONTROLE.BASE_POINTS_EN_BAISSE && basesRequises === 0) { statut = "sans_objet"; raison = "aucun chantier ne part d'une base de l'intervenante"; }
    if (c.type === TYPE_CONTROLE.BASE_POINTS_EN_BAISSE && basesRequises > 0 && !lignes.some((l) => l.base)) {
      statut = "impossible"; raison = "base intervenante pas encore reprise : pas de points à comparer";
    }
    const nc = nonControles[c.type] || [];
    return { ...c, statut, raison, nbAlertes: nb, nonControles: nc,
      detail: c.type === TYPE_CONTROLE.HEURES_SANS_AVANCEMENT ? `période du ${dateFr(debut)} au ${dateFr(date)}` : null };
  });
  const mentions = [];
  if (!avecPrecedente) mentions.push(`Avancement en baisse : ${MENTION_PAS_DE_PRECEDENTE} (aucune situation validée avant le ${dateFr(date)}).`);

  return {
    date, debutPeriode: debut, alertes, controles, mentions,
    nbLignes: lignes.length, nbChantiers: parChantier.size,
    nbAVerifier: alertes.filter((a) => a.niveau === NIVEAU_ALERTE.A_VERIFIER).length,
    nbInformation: alertes.filter((a) => a.niveau === NIVEAU_ALERTE.INFORMATION).length,
  };
}
