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
// référence interne, chemins de stockage.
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
import { libelleStrategie } from "../listeOpportunites.mjs";
import { normaliserReglages, mentionsPropres } from "./reglagesModeles.mjs";
import { normaliserPresentation, BLOCS } from "./presentation.mjs";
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
    ligne("Mensualité estimée", lire(resultat, "financement", "mensualite"), "euros_mois"),
  ];
}

function logementsPublics(donnees) {
  const champ = lire(donnees, "entrees", "lots");
  const lots = Array.isArray(champ?.valeur) ? champ.valeur.filter((l) => l && (l.type ?? "") !== "" && l.type !== "Sélectionner") : [];
  const nature = champ?.nature === "a_confirmer" ? null : natureLibelle(champ?.nature);
  return lots.map((l, i) => {
    const connu = typeof l.loyer === "number" && Number.isFinite(l.loyer) && l.loyer > 0;
    return { libelle: `Logement ${i + 1}`, type: txt(l.type), loyer: connu ? texteValeur("euros_mois", l.loyer).replace("+", "") : A_CONFIRMER_PUBLIC, aConfirmer: !connu, nature: connu ? nature : null };
  });
}

/**
 * @param {object} p
 * @param {object} p.opportunite  ligne invest_opportunites (titre, accroche, description, points_forts, risques, secteur_public, strategie, selection)
 * @param {object|null} p.version  version utilisée (brouillon ou validée) : donnees, validee_le, valide_jusquau, numero
 * @param {object|null} p.bien     ligne invest_biens (seulement la ville est lue ; l'adresse sert au contrôle d'alerte)
 * @param {object} p.reglages      réglages admin courants (ignorés pour une version validée qui a figé les siens)
 * @param {object} p.urlsPhotos    { chemin: lien } liens temporaires des photos
 */
export function construireDonneesPubliques({ opportunite = {}, version = null, bien = null, reglages = null, urlsPhotos = {} } = {}) {
  const donnees = version?.donnees && typeof version.donnees === "object" ? version.donnees : {};
  const validee = !!version?.validee_le;
  const gelee = validee && donnees.presentation && typeof donnees.presentation === "object" ? donnees.presentation : null;
  const photosSource = photosDeVersion(version, opportunite.selection);
  const conf = normaliserPresentation(gelee || opportunite.selection?.presentation, { opportunite, donnees, photos: photosSource });
  const modele = normaliserReglages(gelee?.modele || reglages);

  const proposes = indicateursProposes(donnees);
  const indicateurs = conf.indicateurs
    .map((cle) => proposes.find((i) => i.cle === cle && i.selectionnable))
    .filter(Boolean)
    .map((i) => ({ cle: i.cle, libelle: i.libelle, texte: i.texte, nature: natureLibelle(i.nature) }));

  const choisies = conf.photos.map((c) => photosSource.find((p) => p.chemin === c)).filter(Boolean);
  // Ordre du consultant : la première photo choisie est la photo principale du support.
  const photos = choisies
    .filter((p) => typeof urlsPhotos?.[p.chemin] === "string" && urlsPhotos[p.chemin])
    .map((p, i) => ({ url: urlsPhotos[p.chemin], principale: i === 0 }));

  const ville = txt(lire(donnees, "bien", "ville", "valeur")) || txt(bien?.ville);
  const secteur = txt(opportunite.secteur_public);
  const blocs = Object.fromEntries(BLOCS.map(({ cle }) => [cle, conf.blocs[cle] !== false]));
  const risques = (Array.isArray(opportunite.risques) ? opportunite.risques : []).map(txt).filter(Boolean);

  const mentions = [MENTION_PREVISIONNELLE, ...mentionsPropres([...modele.mentions_defaut, ...conf.mentions])];
  const alertes = controlerConfidentialite({
    opportunite: { titre: conf.titre, accroche: conf.accroche, description: conf.description, points_forts: conf.points_forts, mentions: conf.mentions.join(" "), secteur_public: secteur },
    donnees: {}, bien,
  });

  return {
    format: conf.format,
    variante: modele.variante_fiche,
    strategie: libelleStrategie(opportunite.strategie || donnees.strategie),
    titre: conf.titre,
    accroche: conf.accroche,
    description: conf.description,
    points_forts: conf.points_forts,
    ville,
    secteur,
    indicateurs,
    blocs,
    financement: blocs.financement ? lignesFinancement(donnees.resultat) : [],
    logements: blocs.lots ? logementsPublics(donnees) : [],
    risques: blocs.risques ? risques : [],
    localisation: blocs.localisation ? { ville, secteur } : null,
    photos,
    mentions,
    coordonnees: { nom: modele.coordonnees.nom, telephone: modele.coordonnees.telephone, email: modele.coordonnees.email },
    validite: validee ? { validee: true, jusquau: txt(version.valide_jusquau).slice(0, 10) || null, jours: null } : { validee: false, jusquau: null, jours: modele.duree_validite_jours },
    version: { numero: Number.isInteger(version?.numero) ? version.numero : null, validee },
    alertes,
  };
}
