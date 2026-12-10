// src/Invest/opportunites/supports/donneesPubliques.mjs — données PUBLIQUES d'un
// support (tâche 10).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : `donneesPubliques.js`.
//
// RÈGLE : l'objet renvoyé est construit CHAMP PAR CHAMP (liste blanche), jamais
// en copiant ou en filtrant l'opportunité, la version ou le bien. Ce qui n'est
// pas écrit ici ne peut donc pas sortir, même si l'opportunité reçoit demain
// une nouvelle colonne. Jamais présents : adresse, vendeur, agence, lien
// d'annonce, prix négocié ou d'acquisition, ligne de coût par poste, notes et
// commentaires internes, historique de négociation, identifiants de la base,
// chemins de stockage. Seule exception, décision explicite de Matthieu du
// 09/12/2026 (tâche 3c réseaux) : la référence du bien dans le Stock de biens
// (`invest_biens.reference_interne`, ex. « PFI-0161 ») sort sous la clé
// `reference_bien`, pour repérer le bien lors d'un appel client. Elle ne dit
// rien de l'adresse. La référence de l'opportunité (OPP-…) reste en pied de page.
//
// Autorisés : ville et secteur public ; les textes commerciaux de la
// configuration ; les indicateurs CHOISIS (jamais « à confirmer ») ; le coût
// global, les honoraires Profero Invest (ligne distincte), l'apport, l'emprunt
// et la mensualité estimés ; les logements (type, loyer estimé) ; les risques ;
// les photos choisies (liens fournis par l'appelant) ; les mentions ; les
// coordonnées commerciales des réglages ; la validité.
//
// Les textes saisis par le consultant sont repris tels quels : s'ils
// contiennent une donnée interdite (adresse, téléphone, lien…), `alertes` le
// signale (contrôle de la checklist) ; rien n'est masqué en silence.

import { MENTION_PREVISIONNELLE } from "../../ficheClientInvestisseur.mjs";
import { controlerConfidentialite } from "../checklist.mjs";
import { photosDeVersion } from "../photosOpportunite.mjs";
import { ordonnerPhotosSupport, estProjection } from "../natureVisuel.mjs";
import { libelleStrategie } from "../listeOpportunites.mjs";
import { normaliserReglages, mentionsPropres } from "./reglagesModeles.mjs";
import { normaliserPresentation, BLOCS, reglesActuelles } from "./presentation.mjs";
import { coordonneesGenerales, coordonneesPropres } from "./carteConseiller.mjs";
import { visibiliteInformations } from "./informationsPubliees.mjs";
import { indicateursProposes, texteValeur, valeurPubliable, natureLibelle, A_CONFIRMER_PUBLIC } from "./indicateursPublics.mjs";

const txt = (v) => (typeof v === "string" ? v.trim() : "");
const lire = (obj, ...chemin) => chemin.reduce((c, k) => (c == null || typeof c !== "object" ? undefined : c[k]), obj);

function ligne(libelle, indic, unite = "euros") {
  const v = valeurPubliable(indic);
  return { libelle, texte: texteValeur(unite, v), aConfirmer: v === null, nature: v === null ? null : natureLibelle(indic.nature) };
}

function lignesFinancement(resultat) {
  if (!resultat) return [];
  const honoraires = (lire(resultat, "investissement", "lignes") || []).find((l) => l?.cle === "honoraires");
  return [
    ligne("Investissement global", lire(resultat, "investissement", "investissementGlobal")),
    ...(honoraires ? [ligne("dont honoraires Profero Invest", honoraires)] : []),
    ligne("Apport", lire(resultat, "financement", "apport")),
    ligne("Montant emprunté", lire(resultat, "financement", "montantEmprunte")),
    ligne("Mensualité estimée", lire(resultat, "financement", "mensualite"), "montant_mois"), // un montant : jamais de « + »
  ];
}

function logementsPublics(donnees) {
  const champ = lire(donnees, "entrees", "lots");
  const lots = Array.isArray(champ?.valeur) ? champ.valeur.filter((l) => l && (l.type ?? "") !== "" && l.type !== "Sélectionner") : [];
  const nature = champ?.nature === "a_confirmer" ? null : natureLibelle(champ?.nature);
  return lots.map((l, i) => {
    const connu = typeof l.loyer === "number" && Number.isFinite(l.loyer) && l.loyer > 0;
    return { libelle: `Logement ${i + 1}`, type: txt(l.type), loyer: connu ? texteValeur("montant_mois", l.loyer) : A_CONFIRMER_PUBLIC, aConfirmer: !connu, nature: connu ? nature : null };
  });
}

/**
 * @param {object} p
 * @param {object} p.opportunite  ligne invest_opportunites (titre, accroche, description, points_forts, risques, secteur_public, strategie, selection)
 * @param {object|null} p.version  version utilisée (brouillon ou validée) : donnees, validee_le, valide_jusquau, numero
 * @param {object|null} p.bien     ligne invest_biens (seules la ville et la référence interne sont lues ; l'adresse sert au contrôle d'alerte)
 * @param {object} p.reglages      réglages admin courants (ignorés pour une version validée qui a figé les siens)
 * @param {object} p.urlsPhotos    { chemin: lien } liens temporaires des photos
 * @param {object|null} p.contact  brouillon seulement : coordonnées du support (`contactAFiger`) ; ignoré pour une version validée
 */
export function construireDonneesPubliques(params = {}) {
  return assembler(params).pub;
}

/**
 * Coordonnées du support : carte du conseiller (figée si validée), sinon coordonnées générales.
 * Carte du conseiller retirée des informations publiées (tâche 3l réseaux) : coordonnées
 * générales des Réglages (jamais aucun contact).
 */
function coordonneesDuSupport({ validee, version, modele, contact, conseiller = true }) {
  if (!conseiller) return coordonneesGenerales(modele.coordonnees);
  const source = validee ? version?.donnees_publiques?.coordonnees : contact;
  if (source && typeof source === "object" && source.source === "conseiller") return coordonneesPropres(source);
  return coordonneesGenerales(modele.coordonnees);
}

/**
 * Données publiques avec TOUTES les informations (choix ignoré) : sert seulement à l'éditeur,
 * pour savoir quels blocs ont des données (`informationsDisponibles`). Jamais à un support.
 */
export function construireDonneesPubliquesCompletes(params = {}) {
  return assembler({ ...params, toutAfficher: true }).pub;
}

function assembler({ opportunite = {}, version = null, bien = null, reglages = null, urlsPhotos = {}, contact = null, toutAfficher = false } = {}) {
  const donnees = version?.donnees && typeof version.donnees === "object" ? version.donnees : {};
  const validee = !!version?.validee_le;
  const gelee = validee && donnees.presentation && typeof donnees.presentation === "object" ? donnees.presentation : null;
  const photosSource = photosDeVersion(version, opportunite.selection);
  // Version figée : une version validée avant la tâche 3c réseaux garde exactement son contenu.
  const historique = !reglesActuelles(version);
  const conf = normaliserPresentation(gelee || opportunite.selection?.presentation, { opportunite, donnees, photos: photosSource, historique });
  const modele = normaliserReglages(gelee?.modele || reglages);
  // Informations publiées (tâche 3l réseaux) : le SEUL choix, appliqué ici pour tous les supports.
  // Version validée sans clé `informations` figée (validée avant la tâche 3l) : visibilité d'avant.
  const heritee = validee && !(gelee && gelee.informations && typeof gelee.informations === "object");
  const vis = toutAfficher ? visibiliteInformations({}, {}) : visibiliteInformations(conf, { heritee });

  const proposes = indicateursProposes(donnees, { historique });
  const indicateurs = conf.indicateurs
    .map((cle) => proposes.find((i) => i.cle === cle && i.selectionnable))
    .filter(Boolean)
    .map((i) => ({ cle: i.cle, libelle: i.libelle, texte: i.texte, nature: natureLibelle(i.nature) }));

  // Ordre du consultant : la première photo choisie est la photo principale du support.
  // Tâche P2b réseaux sociaux : réelle ou visuel de projection, l'ordre choisi est respecté
  // (`ordonnerPhotosSupport`) ; un visuel de projection porte `projection: true` (clé absente pour une photo réelle : versions anciennes identiques),
  // que tous les rendus et la page publique lisent pour incruster la mention.
  const choisies = ordonnerPhotosSupport(conf.photos.map((c) => photosSource.find((p) => p.chemin === c)).filter(Boolean)
    .filter((p) => typeof urlsPhotos?.[p.chemin] === "string" && urlsPhotos[p.chemin]));
  const photos = choisies.map((p, i) => ({ url: urlsPhotos[p.chemin], principale: i === 0, ...(estProjection(p) ? { projection: true } : {}) }));

  const ville = txt(lire(donnees, "bien", "ville", "valeur")) || txt(bien?.ville);
  const secteur = txt(opportunite.secteur_public);
  // Référence du bien (Stock de biens) : texte court, sinon rien (pas de « · » orphelin sur les supports).
  // Version validée : UNIQUEMENT la valeur figée dans la version, jamais le bien lu en direct.
  const figee = (v) => (typeof v === "string" ? v : "");
  const referenceBien = (validee
    ? txt(figee(gelee?.reference_bien) || figee(version?.donnees_publiques?.reference_bien))
    : txt(bien?.reference_interne)).slice(0, 40);
  const blocs = Object.fromEntries(BLOCS.map(({ cle }) => [cle, conf.blocs[cle] !== false]));
  const informations = vis;
  const risques = (Array.isArray(opportunite.risques) ? opportunite.risques : []).map(txt).filter(Boolean);

  const mentions = [MENTION_PREVISIONNELLE, ...mentionsPropres([...modele.mentions_defaut, ...conf.mentions])];
  const alertes = controlerConfidentialite({
    opportunite: { titre: conf.titre, accroche: conf.accroche, description: conf.description, points_forts: conf.points_forts, mentions: conf.mentions.join(" "), secteur_public: secteur },
    donnees: {}, bien,
  });

  const pub = {
    format: conf.format,
    variante: modele.variante_fiche,
    strategie: libelleStrategie(opportunite.strategie || donnees.strategie),
    reference_bien: referenceBien,
    titre: conf.titre,
    accroche: conf.accroche,
    description: vis.projet ? conf.description : "",
    points_forts: vis.points_forts ? conf.points_forts : [],
    ville,
    secteur,
    indicateurs,
    blocs,
    informations,
    financement: vis.financement ? lignesFinancement(donnees.resultat) : [],
    logements: vis.logements ? logementsPublics(donnees) : [],
    risques: vis.risques ? risques : [],
    localisation: vis.localisation ? { ville, secteur } : null,
    photos,
    mentions,
    coordonnees: coordonneesDuSupport({ validee, version, modele, contact, conseiller: vis.conseiller }),
    validite: validee ? { validee: true, jusquau: txt(version.valide_jusquau).slice(0, 10) || null, jours: null } : { validee: false, jusquau: null, jours: modele.duree_validite_jours },
    version: { numero: Number.isInteger(version?.numero) ? version.numero : null, validee },
    alertes,
  };
  return { pub, conf, modele, donnees, validee, version, opportunite, bien, historique, heritee };
}

// ─── Plan de répartition des lots (réseaux sociaux, tâche P1) ───────────────
// Tout l'objet public, plus le total des loyers mensuels estimés LU dans le
// résultat du moteur (`resultat.exploitation.loyersMensuels`, la somme que le
// moteur fait déjà) : jamais additionné ici. Seulement si les logements sont
// publiés (sinon null). Un total incomplet reste « à confirmer ».
// Les logements gardent la liste blanche ci-dessus (type, loyer, nature) : aucune
// surface ni aucun étage n'en sort aujourd'hui (le Simulateur ne les transmet
// pas aux opportunités) ; le plan est alors schématique.
export function construireDonneesPlanLots(params = {}) {
  const { pub, donnees } = assembler(params);
  return {
    ...pub,
    loyers_total: pub.logements.length
      ? ligne("Loyers mensuels estimés", lire(donnees, "resultat", "exploitation", "loyersMensuels"), "montant_mois")
      : null,
  };
}

// ─── Mémorandum d'investissement (tâche 11) ──────────────────────────────────
// Données publiques du mémorandum : tout l'objet public de la fiche, plus les
// blocs du mémorandum, construits CHAMP PAR CHAMP à partir du résultat du
// moteur de calcul (jamais recalculé ici). Toujours exclus : prix d'acquisition
// et prix négocié, budget travaux (le total n'est pas public ; il est inclus
// dans l'investissement global), ligne de coût par poste, adresse, vendeur,
// agence, lien d'annonce, notes. La référence de l'opportunité (commerciale,
// sans lien avec l'adresse) figure en pied de page, à la demande de Matthieu.

const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const sp = (s) => s.replace(/[\u202f\u00a0]/g, " ");

/** Ligne d'une saisie du dossier (valeur brute, pas un ratio). */
function ligneSaisie(libelle, entree, format) {
  const v = valeurPubliable(entree);
  return { libelle, texte: v === null ? A_CONFIRMER_PUBLIC : sp(format(v)), aConfirmer: v === null, nature: v === null ? null : natureLibelle(entree.nature) };
}

export function construireDonneesMemorandum(params = {}) {
  const { pub, conf, modele, donnees, validee, version, opportunite, bien, historique, heritee } = assembler(params);
  const r = donnees.resultat;
  const cle = opportunite.strategie || donnees.strategie || "";
  const e = lire(donnees, "entrees") || {};
  const caracteristiques = [
    ligneSaisie("Nombre de logements", lire(donnees, "bien", "nb_lots"), (v) => nf0.format(v)),
    ligneSaisie("Surface", lire(donnees, "bien", "surface"), (v) => `${nf0.format(v)} m²`),
  ];
  const avantApres = [
    { libelle: "Nombre de logements", avant: ligne("", lire(r, "division", "lotsExistants"), "nombre"), apres: ligne("", lire(r, "division", "lotsProjetes"), "nombre") },
    { libelle: "Surface", avant: ligne("", lire(r, "division", "surfaceExistante"), "m2"), apres: ligne("", lire(r, "division", "surfaceProjetee"), "m2") },
  ];
  const exploitation = [
    ligne("Loyers annuels (hors vacance)", lire(r, "exploitation", "loyersAnnuels")),
    ligne("Vacance locative estimée", lire(r, "exploitation", "vacance")),
    ligne("Charges annuelles", lire(r, "exploitation", "chargesAnnuelles")),
    ligne("Revenu net annuel avant financement", lire(r, "exploitation", "revenuNetAnnuel")),
    ligne("Rentabilité brute", lire(r, "exploitation", "rentabiliteBrute"), "pct"),
    ligne("Rentabilité nette avant financement et fiscalité", lire(r, "exploitation", "rentabiliteNette"), "pct"),
    ligne("Cash-flow mensuel avant fiscalité", lire(r, "financement", "cashflowMensuel"), "euros_mois"),
  ];
  const marge = [
    ligne("Prix de revente estimé", lire(r, "achatRevente", "prixRevente")),
    ligne("Coût de revient", lire(r, "achatRevente", "coutRevient")),
    ligne("Marge prévisionnelle", lire(r, "achatRevente", "margePrevisionnelle")),
    ligne("Marge en % du coût de revient", lire(r, "achatRevente", "margePct"), "pct"),
    ligne("Capitaux mobilisés", lire(r, "achatRevente", "capitauxMobilises")),
    ligne("Durée estimée de l'opération", lire(r, "achatRevente", "dureeMois"), "mois"),
  ];
  const division = [
    // « Logements après travaux » (= lots projetés) plutôt que « Lots créés » : décision de Matthieu du 09/12/2026.
    // Version validée avant cette décision : contenu figé inchangé (« Lots créés »).
    historique ? ligne("Lots créés", lire(r, "division", "lotsCrees"), "nombre") : ligne("Logements après travaux", lire(r, "division", "lotsProjetes"), "nombre"),
    ligne("Valeur finale estimée", lire(r, "division", "valeurFinale")),
    ligne("Création de valeur estimée", lire(r, "division", "creationValeur")),
  ];
  const patrimoine = [
    ligne("Investissement global au m²", lire(r, "patrimonial", "prixM2"), "euros_m2"),
    ligne("Valeur patrimoniale estimée", lire(r, "patrimonial", "valeurPatrimoniale")),
    ligne("Potentiel de valorisation estimé", lire(r, "patrimonial", "potentielValorisation")),
  ];
  const hypotheses = [
    ligneSaisie("Taux d'emprunt", e.tauxEmprunt, (v) => `${nf1.format(v)} %`),
    ligneSaisie("Durée d'emprunt", e.dureeAnnees, (v) => `${nf0.format(v)} ans`),
    ligneSaisie("Vacance locative", e.vacancePct, (v) => `${nf1.format(v)} %`),
    ligneSaisie("Assurance emprunteur", e.assuranceEmprunteurPct, (v) => `${nf1.format(v)} %`),
  ];
  const alertes = [...pub.alertes, ...controlerConfidentialite({
    opportunite: { titre: "", accroche: "", description: "", points_forts: [], mentions: [conf.environnement, conf.programme, conf.hypotheses].join(" "), secteur_public: "" },
    donnees: {}, bien,
  })];
  // Version validée avant la tâche 3l réseaux : le mémorandum présente toujours le plan de
  // financement, les logements, les risques et la localisation (les anciens « blocs visibles »
  // de la fiche ne s'y appliquaient pas). Sinon : les informations publiées, comme partout.
  const risques = (Array.isArray(opportunite.risques) ? opportunite.risques : []).map(txt).filter(Boolean);
  const herite = heritee ? {
    financement: lignesFinancement(r),
    logements: logementsPublics(donnees),
    risques,
    localisation: { ville: pub.ville, secteur: pub.secteur },
    informations: { ...pub.informations, financement: true, logements: true, risques: true, localisation: true },
  } : {};
  return {
    ...pub,
    ...herite,
    alertes,
    reference: txt(opportunite.reference),
    date_version: validee ? txt(version.validee_le).slice(0, 10) || null : null,
    strategie_cle: cle,
    memo: {
      environnement: conf.environnement, programme: conf.programme, hypotheses_texte: conf.hypotheses,
      caracteristiques, avant_apres: avantApres, exploitation: cle === "achat_revente" ? [] : exploitation,
      marge: cle === "achat_revente" ? marge : [], division: cle === "division" ? division : [], patrimoine, hypotheses,
      accompagnement: modele.accompagnement_texte,
    },
  };
}
