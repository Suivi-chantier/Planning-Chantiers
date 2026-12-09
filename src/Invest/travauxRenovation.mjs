// ─────────────────────────────────────────────────────────────────────────────
// travauxRenovation — « L'Invest suit les travaux » (projet Passerelles Invest
// ↔ Rénovation, lot 3 : docs/project/PASSERELLES-INVEST-RENOVATION-COMPTE-RENDU.md).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// lignes arrivent en paramètre. Façade front : travauxRenovation.js. Lu aussi
// par la tâche planifiée api/_cron/cron-passerelles-travaux.js.
//
// AUCUN CALCUL NOUVEAU : chaque chiffre vient d'une fonction Rénovation déjà
// utilisée par un écran Rénovation, appelée avec les mêmes entrées.
//   - statut d'un chantier       : statutAffiche + STATUTS_AFFICHAGE (statutsChantier.mjs)
//   - statut de l'opération      : statutOperation (statutsChantier.mjs)
//   - chargé d'affaires          : chargeAffairesEffectif (statutsChantier.mjs)
//   - devis signé (oui / non)    : étape ETAPE_SIGNATURE validée, lue par
//                                  etatsCycleVie (cycleVie.mjs) = même lecture
//                                  que la fiche chantier (table, sinon ancien cycle repris)
//   - montant du devis signé     : `ref` de facturationLogement (facturationOperation.mjs)
//                                  = lireMontantReference(meta, prixVenduPhasage) =
//                                  le « Marché HT », base du « Reste à facturer »
//   - facturé / encaissé         : bandeau de facturationLogement, total par
//                                  agregerFacturationOperation (mêmes fonctions que
//                                  l'onglet Facturation de l'opération)
//   - avancement d'un logement   : avancementChantier(ouvrages) et, pour le poids,
//                                  prixHTOuvrage (chantierFinance.mjs) : les briques
//                                  exactes de brut.avancementChantier / brut.prixHTChantier
//                                  de computeChantierFinance, le chiffre « Par logement »
//                                  de la page Opération ;
//     avancement de l'opération  : agregerOperation (operationExportModele.mjs) puis
//                                  avancementCarteOperation (listeOperations.mjs).
//     De chantierFinance.mjs, SEULES ces deux briques sont importées : heures,
//     main-d'œuvre, achats, marges et coût réel ne sont ni calculés ni
//     renvoyés par ce module (Q5 de François).
//
// Décisions de François : Q5 (montants visibles, jamais de coût), Q8 (devis
// signé = étape « Devis signé » validée ; montant = montant de référence de
// facturation), Q9 (AUCUNE date de fin prévue), Q10 (destinataire des
// notifications : conseiller du bien, sinon conseiller de l'acquéreur, sinon
// « notification sans destinataire : conseiller non renseigné »).
// ─────────────────────────────────────────────────────────────────────────────
import {
  STATUTS_AFFICHAGE, statutAffiche, statutOperation, chargeAffairesEffectif, ETAPE_SIGNATURE,
} from "../Renovation/statutsChantier.mjs";
import { estChantierArchive, estChantierActif, estChantierTermine, statutDuChantier } from "../Renovation/chantierActif.mjs";
import { etatsCycleVie } from "../Renovation/cycleVie.mjs";
import { agregerFacturationOperation } from "../Renovation/facturationOperation.mjs";
import { agregerOperation } from "../Renovation/operationExportModele.mjs";
import { avancementCarteOperation } from "../Renovation/listeOperations.mjs";
import { avancementChantier, prixHTOuvrage } from "../chantierFinance.mjs";
import { identifiantPourNom } from "./notificationsAuto.mjs";

const txt = (v) => (v == null ? "" : String(v).trim());
const arr = (v) => (Array.isArray(v) ? v : []);
const memeId = (a, b) => txt(a) !== "" && txt(a) === txt(b);
const jourFr = (iso) => { const j = txt(iso).slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(j) ? j.split("-").reverse().join("/") : ""; };

/** Champs qui ne sont JAMAIS montrés côté Invest (Q5). Sert au contrôle du script de vérification. */
export const CHAMPS_JAMAIS_INVEST = Object.freeze([
  "heures", "coutMO", "moReel", "achats", "mat", "marge", "coutReel", "fg", "pointages", "commandes",
]);

/** Libellés et explications : les mêmes que l'onglet Facturation de l'opération (Rénovation). */
export const LIBELLES = Object.freeze({
  devisSigne: "Devis signé",
  devisSigneExplication: "Marché HT de la fiche chantier (somme des ouvrages du phasage, ou montant saisi à la main), base du « Reste à facturer ». Affiché une fois l'étape « Devis signé » du cycle de vie validée.",
  facture: "Facturé",
  encaisse: "Encaissé",
  factureExplication: "Les chiffres du bloc « Facturation client » de chaque fiche chantier (factures saisies et ProGBat), en montants HT.",
  nonSigne: "devis non signé",
});

// ─── Devis signé (Q8) ────────────────────────────────────────────────────────
/**
 * L'étape « Devis signé » est-elle validée ? Même lecture que la fiche
 * chantier (etatsCycleVie : ligne de chantier_cycle_vie, sinon ancien cycle
 * repris du phasage).
 * @param {{ lignes?: object[], meta?: object|null }} p
 */
export function devisSigne({ lignes = [], meta = null } = {}) {
  return etatsCycleVie({ meta, lignes: arr(lignes) }).etats?.[ETAPE_SIGNATURE]?.fait === true;
}

/** Phasages reliés à CE chantier (lien explicite chantier_id, comme la page Opération). */
const phasagesDu = (phasages, chantierId) => arr(phasages).filter((p) => p && memeId(p.chantier_id, chantierId));

/** meta du phasage du chantier (ancien cycle de vie), null sans phasage ou s'il y en a plusieurs. */
export function metaDuChantier(phasages, chantierId) {
  const ph = phasagesDu(phasages, chantierId);
  return ph.length === 1 ? ph[0]?.plan_travaux?.meta || null : null;
}

// ─── Avancement (même chiffre que la page Opération) ─────────────────────────
/**
 * Avancement d'UN logement. Calculable seulement pour un chantier en
 * exploitation (comme la page Opération), avec UN phasage relié qui a des
 * ouvrages chiffrés. Sinon « non calculable » et la raison, jamais 0 %.
 * → { calculable, valeur|null, texte, raison, poids }   (poids = prix HT, interne)
 */
export function avancementLogement(chantier, phasages = []) {
  if (!estChantierActif(chantier, { inclureTermines: true })) {
    return { calculable: false, valeur: null, texte: "non calculable", raison: "hors chiffres (chantier à l'étude, perdu ou archivé)", poids: 0 };
  }
  const ph = phasagesDu(phasages, chantier.id);
  if (ph.length === 0) return { calculable: false, valeur: null, texte: "non calculable", raison: "aucun phasage relié à ce logement", poids: 0 };
  if (ph.length > 1) return { calculable: false, valeur: null, texte: "non calculable", raison: `${ph.length} phasages reliés à ce logement`, poids: 0 };
  if (!arr(ph[0].ouvrages).length) return { calculable: false, valeur: null, texte: "non calculable", raison: "phasage sans ouvrage chiffré", poids: 0 };
  // Les deux briques dont computeChantierFinance tire brut.avancementChantier et
  // brut.prixHTChantier, appelées telles quelles (sans charger les coûts).
  const avancement = avancementChantier(ph[0].ouvrages);
  const valeur = Number.isFinite(avancement) ? avancement : null;
  if (valeur === null) return { calculable: false, valeur: null, texte: "non calculable", raison: "avancement illisible", poids: 0 };
  let poids = 0;
  for (const o of ph[0].ouvrages) poids += prixHTOuvrage(o);
  return { calculable: true, valeur, texte: `${valeur}%`, raison: "", poids };
}

/**
 * Avancement de l'opération : agregerOperation (moyenne pondérée par le vendu
 * HT, même fonction que la page Opération) puis avancementCarteOperation
 * (« non calculable » sans logement chiffré). Seuls l'avancement et son poids
 * sont transmis à agregerOperation.
 */
export function avancementOperation(chantiers = [], parChantier = {}) {
  const fin = {};
  for (const c of arr(chantiers)) {
    const a = parChantier[c?.id];
    if (a?.calculable) fin[c.id] = { finance: { brut: { avancementChantier: a.valeur, prixHTChantier: a.poids } } };
  }
  const agg = agregerOperation(arr(chantiers), fin, []);
  const carte = avancementCarteOperation(agg);
  return { calculable: carte.calculable, valeur: carte.calculable ? carte.barre : null, texte: carte.texte };
}

// ─── Assemblage du bloc « Travaux Profero Rénovation » ───────────────────────
const eurDefaut = (n) => `${Math.round(parseFloat(n) || 0).toLocaleString("fr-FR")} €`;

/**
 * Bloc d'un bien transmis. Lecture seule.
 * @param {object} p
 * @param {object} p.operation      ligne operations (id, nom, charge_affaires_*)
 * @param {object[]} p.chantiers    chantiers de l'opération (archivés écartés ici)
 * @param {object[]} p.phasages     phasages de CES chantiers
 * @param {object} p.lignesCycleVie { chantierId: [lignes de chantier_cycle_vie] }
 * @param {object|null} p.facturation  sortie de useFacturationOperation (agregerFacturationOperation) ; null = lecture en cours
 * @param {string|null} p.erreurFacturation
 * @param {(n:number)=>string} p.eur  mise en forme des montants (celle de l'onglet Facturation)
 * → { operation, statut, chargeAffaires, avancement, chantiers: [...], totaux, aucunChantier }
 */
export function assemblerTravaux({ operation, chantiers = [], phasages = [], lignesCycleVie = {}, facturation = null, erreurFacturation = null, eur = eurDefaut } = {}) {
  const liste = arr(chantiers).filter((c) => c && !estChantierArchive(c));
  const statutOp = statutOperation(liste);
  const logementsFact = new Map(arr(facturation?.pris).concat(arr(facturation?.exclus)).map((l) => [String(l.id), l]));
  const parChantier = {};
  const signes = [];

  const lignes = liste.map((c) => {
    const s = statutAffiche(c);
    const signe = devisSigne({ lignes: lignesCycleVie?.[c.id] || [], meta: metaDuChantier(phasages, c.id) });
    const av = avancementLogement(c, phasages);
    parChantier[c.id] = av;
    const f = logementsFact.get(String(c.id)) || null;
    const ca = chargeAffairesEffectif(c, operation);
    let devis; let facture; let encaisse;
    if (facturation === null && !erreurFacturation) {
      devis = { montant: null, texte: "…" }; facture = { montant: null, texte: "…" }; encaisse = { montant: null, texte: "…" };
    } else {
      const indispo = erreurFacturation ? `facturation illisible : ${erreurFacturation}` : (f?.raison || "facturation non lue");
      const ok = f?.etat === "ok";
      devis = !signe ? { montant: null, texte: LIBELLES.nonSigne, nonSigne: true }
        : ok ? { montant: f.ref, texte: eur(f.ref) } : { montant: null, texte: indispo };
      facture = ok ? { montant: f.bandeau.emis, texte: eur(f.bandeau.emis) } : { montant: null, texte: indispo };
      encaisse = ok ? { montant: f.bandeau.encaisse, texte: eur(f.bandeau.encaisse) } : { montant: null, texte: indispo };
      if (signe && ok) signes.push(f);
    }
    return {
      id: c.id, nom: c.nom || c.id,
      statut: { id: s, label: STATUTS_AFFICHAGE[s]?.label || s, color: STATUTS_AFFICHAGE[s]?.color || null, bg: STATUTS_AFFICHAGE[s]?.bg || null },
      devisSigne: signe, devis, facture, encaisse,
      avancement: { calculable: av.calculable, texte: av.texte, raison: av.raison, valeur: av.valeur },
      chargeAffaires: ca.nom || null,
    };
  });

  // Totaux : sommes faites par agregerFacturationOperation (aucune autre addition).
  let totaux;
  if (facturation === null && !erreurFacturation) {
    totaux = { pret: false };
  } else if (erreurFacturation) {
    totaux = { pret: true, devis: { texte: `facturation illisible : ${erreurFacturation}` }, facture: { texte: `facturation illisible : ${erreurFacturation}` }, encaisse: { texte: `facturation illisible : ${erreurFacturation}` } };
  } else {
    const nbNonSignes = lignes.filter((l) => !l.devisSigne && estChantierActif(liste.find((c) => c.id === l.id), { inclureTermines: true })).length;
    const totSignes = agregerFacturationOperation(signes).total;
    const t = facturation.total;
    const incomplet = (facturation.incomplet || []).map((l) => l.nom).join(", ");
    totaux = {
      pret: true,
      devis: signes.length === 0
        ? { montant: null, texte: lignes.length ? LIBELLES.nonSigne : "—", detail: lignes.length ? "aucun devis signé dans cette opération" : "" }
        : { montant: totSignes?.ref ?? null, texte: totSignes ? eur(totSignes.ref) : "—", detail: `${signes.length} devis signé${signes.length > 1 ? "s" : ""}${nbNonSignes ? ` ; ${nbNonSignes} logement${nbNonSignes > 1 ? "s" : ""} au devis non signé, non compté${nbNonSignes > 1 ? "s" : ""}` : ""}` },
      facture: t ? { montant: t.emis, texte: eur(t.emis) } : { montant: null, texte: facturation.aucunLogement ? "—" : "total incomplet", detail: incomplet ? `pas de facturation lisible pour ${incomplet}` : "" },
      encaisse: t ? { montant: t.encaisse, texte: eur(t.encaisse) } : { montant: null, texte: facturation.aucunLogement ? "—" : "total incomplet", detail: incomplet ? `pas de facturation lisible pour ${incomplet}` : "" },
    };
  }

  const chargesAffaires = [...new Set(lignes.map((l) => l.chargeAffaires).filter(Boolean))];
  const caOp = chargeAffairesEffectif(null, operation).nom;
  return {
    operation: { id: operation?.id || null, nom: txt(operation?.nom) || "opération sans nom" },
    statut: { id: statutOp.statut, label: statutOp.label, color: statutOp.color, bg: statutOp.bg, raison: statutOp.raison },
    chargeAffaires: chargesAffaires.length ? chargesAffaires.join(", ") : (caOp || null),
    avancement: avancementOperation(liste, parChantier),
    chantiers: lignes,
    totaux,
    aucunChantier: liste.length === 0,
  };
}

// ─── Événements (notifications et proposition de dates) ──────────────────────
export const EVENEMENTS_TRAVAUX = Object.freeze([
  Object.freeze({ id: "devis_signe", titre: "Travaux Rénovation : devis signé" }),
  Object.freeze({ id: "travaux_demarres", titre: "Travaux Rénovation : démarrage" }),
  Object.freeze({ id: "travaux_termines", titre: "Travaux Rénovation : chantiers terminés" }),
]);
const STATUTS_DEMARRES = ["en_cours", "en_pause", "termine"];

/**
 * État des travaux d'une opération (chantiers non archivés) :
 *  - devisSigne : au moins un chantier dont l'étape « Devis signé » est validée ;
 *  - demarres   : au moins un chantier « En cours », « En pause » ou « Terminé »
 *                 (un chantier terminé est forcément passé par « En cours ») ;
 *  - termines   : TOUS les chantiers terminés, au moins un, les perdus ne
 *                 comptent pas = statutOperation(...) « Terminée » (règle
 *                 existante de la page Opérations : aucun chantier à l'étude
 *                 ni en exploitation, au moins un terminé).
 * @param {{ chantiers, phasages?, lignesCycleVie? }} p
 */
export function etatTravaux({ chantiers = [], phasages = [], lignesCycleVie = {} } = {}) {
  const liste = arr(chantiers).filter((c) => c && !estChantierArchive(c));
  return {
    devisSigne: liste.some((c) => devisSigne({ lignes: lignesCycleVie?.[c.id] || [], meta: metaDuChantier(phasages, c.id) })),
    demarres: liste.some((c) => STATUTS_DEMARRES.includes(statutDuChantier(c))),
    termines: statutOperation(liste).statut === "terminee",
    nbChantiers: liste.length,
  };
}

// ─── Proposition « Fin des travaux » (onglet Travaux du dossier) ─────────────
/**
 * Proposition en un clic, seulement si une acquisition existe, que sa fin des
 * travaux est vide et que TOUS les chantiers sont terminés (etatTravaux).
 * Date proposée : la plus tardive des dates de réception (étape « Réception +
 * PV » du cycle de vie, champ « Date de réception »), si CHAQUE chantier
 * terminé en a une. Sinon : saisie sans date pré-remplie, et on dit pourquoi.
 * (Le journal des statuts ne date pas le passage en « Terminé » : il n'est
 * pas utilisé.)
 * → null (rien à proposer) | { date: "AAAA-MM-JJ" | null, raison }
 */
export function propositionFinTravaux({ acquisition = null, chantiers = [], phasages = [], lignesCycleVie = {} } = {}) {
  if (!acquisition || txt(acquisition.travaux_fin_le)) return null;
  if (!etatTravaux({ chantiers, phasages, lignesCycleVie }).termines) return null;
  const termines = arr(chantiers).filter((c) => c && !estChantierArchive(c) && estChantierTermine(c));
  const dates = []; const manquants = [];
  for (const c of termines) {
    const e = etatsCycleVie({ meta: metaDuChantier(phasages, c.id), lignes: lignesCycleVie?.[c.id] || [] }).etats?.reception_pv;
    const d = e?.fait === true ? txt(e?.donnees?.date).slice(0, 10) : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) dates.push(d); else manquants.push(c.nom || c.id);
  }
  if (manquants.length || !dates.length) {
    return { date: null, raison: `Date de réception (étape « Réception + PV ») non renseignée pour : ${manquants.join(", ") || "aucun chantier"}. Saisissez la date de fin.` };
  }
  const date = dates.sort().at(-1);
  return { date, raison: `Date de réception la plus tardive des ${dates.length} chantier${dates.length > 1 ? "s" : ""} (étape « Réception + PV ») : ${jourFr(date)}.` };
}

// ─── Destinataire des notifications Invest (Q10) ─────────────────────────────
export const MESSAGE_SANS_DESTINATAIRE_INVEST = "notification sans destinataire : conseiller non renseigné";
const estAdminRole = (role) => { const r = txt(role).toLowerCase().replace(/\s+/g, "_"); return r === "admin" || r === "super_admin"; };

/**
 * Conseiller du bien (texte libre) ; s'il est vide ou introuvable, conseiller
 * de l'acquéreur ; sinon personne, et cela se dit.
 * @param {{ bien, acquereur, utilisateurs: object[]|null, position: "coupe"|"admin"|"tous" }} p
 *   utilisateurs = null : vérification du compte impossible (navigateur) ;
 *   le nom saisi est alors affiché tel quel, la tâche planifiée vérifie.
 * → { ok, utilisateur, nom, source, libelleSource, ecartes, message, verifie }
 */
export function destinataireInvest({ bien = null, acquereur = null, utilisateurs = null, position = "tous" } = {}) {
  if (position === "coupe") return { ok: false, bloque: "coupe", utilisateur: null, nom: null, source: null, ecartes: [], message: "Passerelles coupées dans les Réglages : aucune notification.", verifie: true };
  const candidats = [
    { source: "conseiller_bien", libelle: "conseiller du bien", nom: txt(bien?.conseiller_profero) },
    { source: "conseiller_acquereur", libelle: "conseiller de l'acquéreur", nom: txt(acquereur?.conseiller) },
  ];
  const ecartes = [];
  for (const c of candidats) {
    if (!c.nom) continue;
    if (utilisateurs === null) {
      return { ok: true, utilisateur: null, nom: c.nom, source: c.source, libelleSource: c.libelle, ecartes, verifie: false,
        message: `Notifications Invest : ${c.libelle}, ${c.nom}.` };
    }
    const id = identifiantPourNom(utilisateurs, c.nom);
    const u = id ? arr(utilisateurs).find((x) => memeId(x?.id, id)) : null;
    if (!u) { ecartes.push({ source: c.source, nom: c.nom, raison: "aucun compte (ou plusieurs) ne répond à ce nom" }); continue; }
    if (position === "admin" && !estAdminRole(u.role)) { ecartes.push({ source: c.source, nom: c.nom, raison: "interrupteur en « Admins seulement (tests) » : réservé aux administrateurs" }); continue; }
    return { ok: true, utilisateur: u, nom: txt(u.nom) || c.nom, source: c.source, libelleSource: c.libelle, ecartes, verifie: true,
      message: `Notifications Invest : ${c.libelle}, ${txt(u.nom) || c.nom}.` };
  }
  const detail = ecartes.length ? ` (${ecartes.map((e) => `${e.nom} : ${e.raison}`).join(" ; ")})` : "";
  return { ok: false, utilisateur: null, nom: null, source: null, libelleSource: "", ecartes, verifie: utilisateurs !== null, message: `${MESSAGE_SANS_DESTINATAIRE_INVEST}${detail}.` };
}

// ─── Notifications Invest (tâche planifiée) ──────────────────────────────────
export const SOURCE_NOTIFICATIONS_TRAVAUX = "passerelles_travaux";
/** Clé « une seule fois par événement et par opération » (colonne action_id, et cle_etat quand la colonne existe). */
export const cleEvenementTravaux = (operationId, evenement) => `${SOURCE_NOTIFICATIONS_TRAVAUX}:${txt(operationId)}:${txt(evenement)}`;

const libelleBien = (b) => [txt(b?.adresse), txt(b?.ville)].filter(Boolean).join(", ") || "bien sans adresse";

/** Texte d'une notification Invest. */
export function contenuNotificationTravaux({ evenement, operation, bien }) {
  const op = txt(operation?.nom) || "opération sans nom";
  const lieu = libelleBien(bien);
  const ev = EVENEMENTS_TRAVAUX.find((e) => e.id === evenement);
  const message = {
    devis_signe: `Opération Rénovation « ${op} » (${lieu}) : un devis est signé. Montants et statuts dans le bloc « Travaux Profero Rénovation » de la fiche du bien.`,
    travaux_demarres: `Opération Rénovation « ${op} » (${lieu}) : les travaux ont démarré (premier chantier « En cours »).`,
    travaux_termines: `Opération Rénovation « ${op} » (${lieu}) : tous les chantiers sont terminés. La fin des travaux peut être validée dans l'onglet Travaux du dossier.`,
  }[evenement];
  return { titre: ev?.titre || "Travaux Rénovation", message: message || "" };
}

// ─── Mémoire « événements déjà vus » (planning_config) ──────────────────────
// Décision de François (09/12/2026) : un événement DÉJÀ atteint quand la tâche
// le découvre pour la première fois est enregistré SANS prévenir personne ;
// seuls les événements atteints ensuite produisent une notification. Pas de
// rafale :
//   - au tout premier passage (aucune mémoire) ;
//   - pour une opération transmise plus tard alors qu'elle est déjà avancée
//     (opération absente de la mémoire) ;
//   - quand le réglage de l'interrupteur a été enregistré depuis le dernier
//     passage (coupé puis rouvert, par exemple) : la date d'enregistrement du
//     réglage (modifie_le) a changé, ce passage sert de nouvelle référence.
// Mémoire : clé planning_config « passerelles_travaux_vus », écrite par la
// seule tâche planifiée (aucune nouvelle table).
export const CLE_MEMOIRE_TRAVAUX = "passerelles_travaux_vus";

/** Lecture tolérante → { modifieLe, operations: { opId: [événements] } } | null (aucune mémoire). */
export function lireMemoireTravaux(valeur) {
  if (!valeur || typeof valeur !== "object" || Array.isArray(valeur)) return null;
  const ops = valeur.operations && typeof valeur.operations === "object" && !Array.isArray(valeur.operations) ? valeur.operations : {};
  const operations = {};
  for (const [id, evts] of Object.entries(ops)) operations[id] = arr(evts).map(String);
  return { modifieLe: txt(valeur.modifie_le) || null, operations };
}

/**
 * Ce que la tâche planifiée doit faire.
 * @param {object} p
 * @param {object[]} p.operations    opérations transmises (invest_bien_id, invest_client_id), non archivées
 * @param {object[]} p.chantiers     chantiers de ces opérations
 * @param {object[]} p.phasages      { chantier_id, plan_travaux: { meta } } de ces chantiers
 * @param {object} p.lignesCycleVie  { chantierId: [lignes] }
 * @param {object[]} p.biens         invest_biens (id, adresse, ville, conseiller_profero)
 * @param {object[]} p.clients       invest_clients (id, conseiller)
 * @param {object[]} p.utilisateurs  utilisateurs (id, nom, email, role, actif)
 * @param {string} p.position        position de l'interrupteur
 * @param {string|null} p.reglageModifieLe  modifie_le du réglage de l'interrupteur
 * @param {object|null} p.memoire    lireMemoireTravaux(valeur de planning_config)
 * @param {Iterable<string>} p.dejaEnvoyees  clés déjà écrites (action_id)
 * → { reference, aEnvoyer: [{ cle, evenement, operation, bien, destinataire, ligne, complement }],
 *     sansDestinataire: [...], silencieux: [{ cle, evenement, operation, raison }], vus: { opId: [événements] } }
 * `vus` = mémoire à enregistrer SANS les envois en cours : la tâche y ajoute
 * chaque envoi réussi (memoireApresEnvoi).
 */
export function planNotificationsTravaux({ operations = [], chantiers = [], phasages = [], lignesCycleVie = {}, biens = [], clients = [], utilisateurs = [], position = "coupe", reglageModifieLe = null, memoire = null, dejaEnvoyees = [] } = {}) {
  const aEnvoyer = []; const sansDestinataire = []; const silencieux = []; const vus = {};
  if (position === "coupe") return { reference: false, aEnvoyer, sansDestinataire, silencieux, vus };
  const reference = !memoire || (memoire.modifieLe || null) !== (txt(reglageModifieLe) || null);
  const deja = new Set([...(dejaEnvoyees || [])].map(String));
  for (const op of arr(operations)) {
    if (!op?.id || !op.invest_bien_id || op.archive_le) continue;
    const ch = arr(chantiers).filter((c) => memeId(c?.operation_id, op.id));
    const etat = etatTravaux({ chantiers: ch, phasages, lignesCycleVie });
    const evenements = [etat.devisSigne && "devis_signe", etat.demarres && "travaux_demarres", etat.termines && "travaux_termines"].filter(Boolean);
    const connus = memoire?.operations?.[op.id];
    const nouvelleOp = connus === undefined;
    const memo = new Set(reference || nouvelleOp ? [] : connus);
    const bien = arr(biens).find((b) => memeId(b?.id, op.invest_bien_id)) || null;
    const acquereur = arr(clients).find((c) => memeId(c?.id, op.invest_client_id)) || null;
    let dest = null;
    for (const evenement of evenements) {
      const cle = cleEvenementTravaux(op.id, evenement);
      if (reference || nouvelleOp) {
        memo.add(evenement);
        silencieux.push({ cle, evenement, operation: op, raison: reference ? "premier passage (référence)" : "opération découverte déjà avancée" });
        continue;
      }
      if (memo.has(evenement)) continue;
      if (deja.has(cle)) { memo.add(evenement); continue; }
      dest ||= destinataireInvest({ bien, acquereur, utilisateurs: arr(utilisateurs), position });
      if (!dest.ok) { sansDestinataire.push({ cle, evenement, operation: op, message: dest.message }); continue; }
      const c = contenuNotificationTravaux({ evenement, operation: op, bien });
      aEnvoyer.push({
        cle, evenement, operation: op, bien, destinataire: dest,
        ligne: {
          recipient: dest.nom, title: c.titre, message: c.message,
          linked_entity_type: "bien", linked_entity_id: txt(op.invest_bien_id),
          action_id: cle, priority: "normal", status: "unread",
          source_module: SOURCE_NOTIFICATIONS_TRAVAUX, created_by: "Passerelles Invest ↔ Rénovation",
        },
        // Colonnes de la migration 20261209163456 (destinataire par compte, clé
        // d'état unique par destinataire) ; repli sans elles si absentes.
        complement: { destinataire_id: String(dest.utilisateur.id), cle_etat: cle },
      });
    }
    vus[op.id] = [...memo];
  }
  return { reference, aEnvoyer, sansDestinataire, silencieux, vus };
}

/**
 * Mémoire à enregistrer après les envois : `vus` du plan + événements dont la
 * notification est écrite (ou l'était déjà). Un envoi raté n'est pas mémorisé :
 * il sera retenté au passage suivant. Opérations non transmises : oubliées.
 */
export function memoireApresEnvoi({ plan, ecrits = [], reglageModifieLe = null } = {}) {
  const operations = {};
  for (const [id, evts] of Object.entries(plan?.vus || {})) operations[id] = [...evts];
  const faits = new Set([...(ecrits || [])].map(String));
  for (const x of arr(plan?.aEnvoyer)) {
    if (!faits.has(x.cle)) continue;
    const id = String(x.operation.id);
    if (!(operations[id] || []).includes(x.evenement)) (operations[id] ||= []).push(x.evenement);
  }
  return { version: 1, modifie_le: txt(reglageModifieLe) || null, operations };
}

/** Lignes de la table invest_action_notifications déjà écrites par ce lot → historique lisible. */
export function historiqueNotifications(lignes = []) {
  return arr(lignes)
    .filter((l) => l?.source_module === SOURCE_NOTIFICATIONS_TRAVAUX)
    .map((l) => ({ titre: txt(l.title), destinataire: txt(l.recipient), le: jourFr(l.created_at) }))
    .sort((a, b) => b.le.split("/").reverse().join("").localeCompare(a.le.split("/").reverse().join("")));
}
