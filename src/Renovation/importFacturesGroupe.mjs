// importFacturesGroupe — règles de l'IMPORT GROUPÉ DE FACTURES (projet
// docs/projets/import-factures-groupe.md, tâches 1 à 3).
//
// Un PDF = une facture. Chaque PDF déposé est archivé (bucket privé
// factures-privees, dossier « a_attribuer »), lu par le même service que la
// saisie unitaire, puis rangé dans la table `factures_a_attribuer`. Tant
// qu'elle n'est pas attribuée, une facture de cette liste n'entre dans AUCUN
// chiffre : aucun écran de coûts, d'encours ou de frais généraux ne lit cette
// table.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : importFacturesGroupe.js. Écritures : importFacturesGroupeDonnees.js.

import { toNum, valeursFactureLue } from "./factureScannee.mjs";
import { detecterAvoir } from "./detectionAvoir.mjs";
import { detecterDeviseLigne, raisonDeviseNonGroupable } from "./detectionDevise.mjs";
import { categorieProposee, estCategorieFg, libelleCategorieFg, NATURE_CHANTIER as NAT_FACT_CHANTIER, NATURE_FRAIS_GENERAUX as NAT_FACT_FG } from "./facturesFraisGeneraux.mjs";

/** Table de la liste « À attribuer ». */
export const TABLE_A_ATTRIBUER = "factures_a_attribuer";

/** Dossier du bucket privé factures-privees où sont archivés les PDF importés. */
export const DOSSIER_A_ATTRIBUER = "a_attribuer";

/** Nombre de fichiers lus en même temps, au maximum. */
export const LECTURES_SIMULTANEES = 3;

export const ETAT_EN_ATTENTE = "en_attente";
export const ETAT_LUE = "lue";
export const ETAT_ILLISIBLE = "illisible";
export const ETATS_LECTURE = [ETAT_EN_ATTENTE, ETAT_LUE, ETAT_ILLISIBLE];

export const MESSAGE_TABLE_ABSENTE = "Import groupé indisponible : la base n'est pas encore à jour.";
export const MESSAGE_ATTRIBUTION =
  "Attribuez chaque facture : « Chantier » ouvre l'écran de vérification déjà rempli (elle part au rapprochement avec ses BL), « Frais généraux » demande la catégorie. Tant qu'elles sont ici, ces factures ne comptent dans aucun chiffre.";
export const MESSAGE_ATTRIBUTION_INDISPONIBLE =
  "Attribution indisponible : la base n'est pas encore à jour (le marquage « attribuée » n'existe pas encore). Les factures restent ici et ne comptent dans aucun chiffre ; « Supprimer » reste possible.";

/** Un fichier est-il un PDF ? (type annoncé ou extension) */
export function estPdf(fichier) {
  if (!fichier) return false;
  return fichier.type === "application/pdf" || /\.pdf$/i.test(String(fichier.name || ""));
}

/**
 * Sépare les fichiers déposés : PDF acceptés, autres refusés (un PDF = une facture).
 * @returns {{ pdf: any[], refuses: any[] }}
 */
export function trierFichiersDeposes(fichiers = []) {
  const pdf = [], refuses = [];
  for (const f of Array.from(fichiers || [])) (estPdf(f) ? pdf : refuses).push(f);
  return { pdf, refuses };
}

/**
 * Découpe une liste en lots de `taille` éléments (dernier lot éventuellement
 * plus court). Les lots sont lus l'un après l'autre : jamais plus de `taille`
 * lectures en même temps.
 */
export function decouperEnLots(liste = [], taille = LECTURES_SIMULTANEES) {
  const n = Math.max(1, Math.floor(Number(taille) || 1));
  const lots = [];
  for (let i = 0; i < liste.length; i += n) lots.push(liste.slice(i, i + n));
  return lots;
}

/** Empreinte SHA-256 valide : 64 caractères hexadécimaux, en minuscules. */
export function empreinteValide(e) {
  return typeof e === "string" && /^[0-9a-f]{64}$/.test(e);
}

/**
 * Doublons de FICHIER (même empreinte), avant tout envoi :
 *  - déjà présent dans la liste « À attribuer » (`empreintesConnues`) ;
 *  - ou déposé deux fois dans le même import (seul le premier est gardé).
 * @param {{ cle: any, empreinte: string }[]} fichiers
 * @param {Iterable<string>} empreintesConnues
 * @returns {{ aEnvoyer: object[], doublons: { fichier: object, motif: "deja_importe" | "meme_import" }[] }}
 */
export function separerDoublonsFichier(fichiers = [], empreintesConnues = []) {
  const connues = new Set(empreintesConnues);
  const vues = new Set();
  const aEnvoyer = [], doublons = [];
  for (const f of fichiers) {
    if (connues.has(f.empreinte)) doublons.push({ fichier: f, motif: "deja_importe" });
    else if (vues.has(f.empreinte)) doublons.push({ fichier: f, motif: "meme_import" });
    else { vues.add(f.empreinte); aEnvoyer.push(f); }
  }
  return { aEnvoyer, doublons };
}

/** N° de facture comparable : espaces de bord retirés, casse ignorée (comme le refus de doublon existant). */
export function numeroComparable(numero) {
  const s = String(numero ?? "").trim();
  return s ? s.toLocaleUpperCase("fr-FR") : "";
}

/**
 * Doublon par fournisseur + n° : même fournisseur reconnu et même n° qu'une
 * facture déjà enregistrée (`factures`) ou déjà dans la liste « À attribuer ».
 * Sans fournisseur reconnu ou sans n° lu : aucune comparaison possible.
 * @param {{ fournisseur_id?: string|null, numero?: string|null }} ligne
 * @param {{ factures?: {id, fournisseur_id, numero}[], aAttribuer?: {id, fournisseur_id, numero}[] }} existants
 * @returns {{ doublon_facture_id: string|null, doublon_a_attribuer_id: string|null }}
 */
export function chercherDoublonNumero(ligne = {}, { factures = [], aAttribuer = [] } = {}) {
  const vide = { doublon_facture_id: null, doublon_a_attribuer_id: null };
  const num = numeroComparable(ligne.numero);
  if (!ligne.fournisseur_id || !num) return vide;
  const meme = (x) => x && x.id !== ligne.id && x.fournisseur_id === ligne.fournisseur_id && numeroComparable(x.numero) === num;
  const f = factures.find(meme);
  const a = aAttribuer.find(meme);
  return { doublon_facture_id: f ? f.id : null, doublon_a_attribuer_id: a ? a.id : null };
}

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * État de lecture d'un fichier :
 *  - lecture en échec → illisible, avec la raison réelle ;
 *  - lecture rendue mais ni n°, ni montant HT, ni montant TTC → illisible ;
 *  - sinon → lue (un champ manquant s'affiche « illisible », jamais 0).
 * @returns {{ etat: string, raison: string|null }}
 */
export function etatLecture(lecture, erreur = null) {
  if (erreur || !lecture || typeof lecture !== "object") {
    const msg = erreur ? String(erreur?.message || erreur).trim() : "";
    return { etat: ETAT_ILLISIBLE, raison: msg || "Lecture impossible : aucune réponse exploitable." };
  }
  const v = valeursFactureLue(lecture);
  if (!String(v.numero || "").trim() && toNum(v.montant_ht) == null && toNum(lecture.montant_ttc) == null) {
    return { etat: ETAT_ILLISIBLE, raison: "Ni numéro de facture ni montant lus sur le document." };
  }
  return { etat: ETAT_LUE, raison: null };
}

/**
 * Ligne à insérer dans `factures_a_attribuer`.
 * Illisible : n°, date et montants restent vides (NULL), jamais 0.
 * @param {{
 *   nomFichier: string, empreinte: string, chemin: string,
 *   lecture?: object|null, erreurLecture?: any,
 *   fournisseur?: { id: string }|null, fournisseurNomLu?: string, tvaLue?: string,
 *   doublons?: { doublon_facture_id, doublon_a_attribuer_id }, saisiPar?: string|null,
 * }} p
 */
export function ligneAAttribuer({
  nomFichier, empreinte, chemin, lecture = null, erreurLecture = null,
  fournisseur = null, fournisseurNomLu = "", tvaLue = "", doublons = null, saisiPar = null,
} = {}) {
  if (!empreinteValide(empreinte)) throw new Error("Empreinte du fichier invalide.");
  if (!chemin) throw new Error("Fichier non archivé : rien à enregistrer.");
  const { etat, raison } = etatLecture(lecture, erreurLecture);
  const lue = etat === ETAT_LUE;
  const v = lue ? valeursFactureLue(lecture) : {};
  const date = lue && DATE_ISO.test(String(v.date_facture || "")) ? v.date_facture : null;
  return {
    fichiers: [chemin],
    nom_fichier: String(nomFichier || "").trim() || "sans nom.pdf",
    empreinte_sha256: empreinte,
    etat_lecture: etat,
    raison_illisible: raison,
    extraction: lecture && typeof lecture === "object" ? lecture : null,
    fournisseur_id: lue && fournisseur?.id ? fournisseur.id : null,
    fournisseur_nom_lu: String(fournisseurNomLu || "").trim() || null,
    tva_lue: String(tvaLue || "").trim() || null,
    numero: lue ? (String(v.numero || "").trim() || null) : null,
    date_facture: date,
    montant_ht: lue ? toNum(v.montant_ht) : null,
    montant_tva: lue ? toNum(lecture?.montant_tva) : null,
    montant_ttc: lue ? toNum(lecture?.montant_ttc) : null,
    doublon_facture_id: lue ? (doublons?.doublon_facture_id || null) : null,
    doublon_a_attribuer_id: lue ? (doublons?.doublon_a_attribuer_id || null) : null,
    saisi_par: saisiPar || null,
  };
}

/**
 * État affiché d'une ligne de la liste « À attribuer ».
 * @returns {{ cle: "doublon"|"lue"|"illisible"|"en_attente"|"inconnu", libelle: string, ton: "success"|"warning"|"danger"|"info" }}
 */
export function etatAffiche(ligne = {}, { attribuees = null } = {}) {
  if (ligne.etat_lecture === ETAT_ILLISIBLE) {
    return { cle: "illisible", libelle: `Lecture impossible${ligne.raison_illisible ? ` : ${ligne.raison_illisible}` : ""}`, ton: "danger" };
  }
  if (ligne.etat_lecture === ETAT_LUE) {
    if (ligne.doublon_facture_id) return { cle: "doublon", libelle: "Doublon : même fournisseur et même n° qu'une facture déjà enregistrée", ton: "warning" };
    if (ligne.doublon_a_attribuer_id && attribuees && new Set(attribuees).has(ligne.doublon_a_attribuer_id)) {
      return { cle: "doublon", libelle: "Doublon : même fournisseur et même n° qu'une facture déjà attribuée", ton: "warning" };
    }
    if (ligne.doublon_a_attribuer_id) return { cle: "doublon", libelle: "Doublon : même fournisseur et même n° qu'une autre facture de cette liste", ton: "warning" };
    return { cle: "lue", libelle: "Lue", ton: "success" };
  }
  if (ligne.etat_lecture === ETAT_EN_ATTENTE) return { cle: "en_attente", libelle: "Lecture en attente", ton: "info" };
  return { cle: "inconnu", libelle: `État inconnu (${ligne.etat_lecture ?? "vide"})`, ton: "danger" };
}

/** Montant affiché : « illisible » quand il est vide (jamais 0 inventé). */
export function montantAffiche(v) {
  const n = toNum(v);
  if (n == null) return "illisible";
  return `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/** Texte de la barre d'avancement : « 12 / 70 lues ». */
export function texteAvancement({ faits = 0, total = 0 } = {}) {
  return `${faits} / ${total} lue${total > 1 ? "s" : ""}`;
}

/** Bilan d'un import, en une phrase. */
export function texteBilanImport({ lues = 0, illisibles = 0, doublonsFichier = 0, erreurs = 0, refuses = 0 } = {}) {
  const parts = [];
  parts.push(`${lues} facture${lues > 1 ? "s" : ""} lue${lues > 1 ? "s" : ""}`);
  if (illisibles) parts.push(`${illisibles} illisible${illisibles > 1 ? "s" : ""} (gardée${illisibles > 1 ? "s" : ""} dans la liste)`);
  if (doublonsFichier) parts.push(`${doublonsFichier} fichier${doublonsFichier > 1 ? "s" : ""} déjà importé${doublonsFichier > 1 ? "s" : ""} (non renvoyé${doublonsFichier > 1 ? "s" : ""})`);
  if (erreurs) parts.push(`${erreurs} en erreur (non enregistré${erreurs > 1 ? "s" : ""})`);
  if (refuses) parts.push(`${refuses} fichier${refuses > 1 ? "s" : ""} refusé${refuses > 1 ? "s" : ""} (pas un PDF)`);
  return parts.join(" · ");
}

/**
 * Lecture de la table en échec parce qu'elle n'existe pas encore en base
 * (migration pas encore appliquée) — à distinguer d'une autre erreur.
 */
export function tableAbsente(error) {
  if (!error) return false;
  const code = String(error.code || "");
  if (code === "42P01" || code === "PGRST205") return true;
  const msg = String(error.message || "");
  return msg.includes(TABLE_A_ATTRIBUER) && /does not exist|schema cache|n'existe pas/i.test(msg);
}

/** Erreur d'insertion due à l'empreinte déjà présente (index unique). */
export function erreurEmpreinteDejaPresente(error) {
  return !!error && String(error.code || "") === "23505" && /empreinte/i.test(String(error.message || "") + String(error.details || ""));
}

// ── Tâche 2 : attribution une par une ───────────────────────────────────────

export const NATURE_ATTRIB_CHANTIER = "chantier";
export const NATURE_ATTRIB_FRAIS_GENERAUX = "frais_generaux";

/**
 * Lecture de la liste en échec parce que les colonnes d'attribution
 * (attribuee_facture_id, attribuee_le) n'existent pas encore en base
 * (migration de la tâche 2 pas encore appliquée).
 */
export function colonneAttributionAbsente(error) {
  if (!error) return false;
  const msg = String(error.message || "") + " " + String(error.details || "");
  if (!/attribuee_(facture_id|le)/.test(msg)) return false;
  const code = String(error.code || "");
  return code === "42703" || code === "PGRST204" || /does not exist|could not find|schema cache|n'existe pas/i.test(msg);
}

/** Ligne déjà attribuée (elle a quitté la liste, son empreinte reste). */
export function estAttribuee(ligne) {
  return !!(ligne && (ligne.attribuee_le || ligne.attribuee_facture_id));
}

/** Lignes encore à attribuer (celles affichées et comptées). */
export function lignesNonAttribuees(lignes = []) {
  return (lignes || []).filter((l) => l && !estAttribuee(l));
}

/** Identifiants des lignes déjà attribuées (pour le libellé des doublons). */
export function idsAttribuees(lignes = []) {
  return (lignes || []).filter(estAttribuee).map((l) => l.id);
}

// ── Avoirs fournisseurs ─────────────────────────────────────────────────────
//
// La lecture automatique (même service que la saisie unitaire) ne renvoie pas
// de type de document : un AVOIR revient avec ses montants recopiés EN
// POSITIF, et seule sa liste `incertitudes` le signale (« Le document est un
// AVOIR … à traiter comme un crédit »). Enregistré comme facture, il
// AJOUTERAIT un coût au lieu de le retirer. Détection prudente : au moindre
// signe, la ligne est traitée en avoir (bloquée comme facture) ; une fausse
// alerte se lève à la main (« Supprimer » puis saisie unitaire), une facture
// positive enregistrée à tort fausse les coûts.

// Détection d'un avoir : module partagé avec la saisie unitaire (detectionAvoir.mjs,
// tâche 4) — une seule règle pour l'import groupé, « Nouvelle facture » et
// « Scanner un document ».
export { detecterAvoir, montantAvoirAffiche, texteBlocageAvoir } from "./detectionAvoir.mjs";
// Facture en devise étrangère (tâche 6) : module partagé avec la saisie
// unitaire (detectionDevise.mjs). Jamais de conversion : montant à saisir en
// euros, une par une.
export { detecterDeviseLigne, montantDeviseAffiche, badgeDevise, raisonDeviseNonGroupable } from "./detectionDevise.mjs";

/**
 * Seules les lignes lues ou illisibles s'attribuent (une illisible se complète
 * à la main). Un avoir ne s'attribue JAMAIS comme facture (chantier ou frais
 * généraux) : il se saisit par le circuit des avoirs.
 */
export function attributionPossible(ligne, extraction = null) {
  return !!ligne && !estAttribuee(ligne) && (ligne.etat_lecture === ETAT_LUE || ligne.etat_lecture === ETAT_ILLISIBLE)
    && !detecterAvoir(ligne, extraction).avoir;
}

/**
 * Lecture stockée à l'import, rejouée à l'attribution (aucune seconde lecture).
 *  - lue : la lecture brute (`extraction`, avec ses BL et frais) ; à défaut,
 *    les colonnes lues (n°, date, montants) — un champ vide reste vide ;
 *  - illisible : aucune lecture, champs à compléter à la main (jamais 0).
 * `tva` et `nom` servent à reconnaître le fournisseur, comme à l'import.
 * @returns {{ lecture: object|null, illisible: boolean, raison: string|null, tva: string, nom: string }}
 */
export function lectureStockee(ligne = {}, extraction = null) {
  const tva = String(ligne?.tva_lue || "").trim();
  if (ligne?.etat_lecture !== ETAT_LUE) {
    return { lecture: null, illisible: true, raison: ligne?.raison_illisible || null, tva, nom: String(ligne?.fournisseur_nom_lu || "").trim() };
  }
  const lecture = extraction && typeof extraction === "object" && !Array.isArray(extraction)
    ? extraction
    : {
        fournisseur: ligne.fournisseur_nom_lu || "", tva_fournisseur: ligne.tva_lue || "",
        numero: ligne.numero || "", date_facture: ligne.date_facture || "",
        montant_ht: ligne.montant_ht ?? null, montant_tva: ligne.montant_tva ?? null, montant_ttc: ligne.montant_ttc ?? null,
        bls: [], frais: [],
      };
  return { lecture, illisible: false, raison: null, tva, nom: String(ligne.fournisseur_nom_lu || lecture.fournisseur || "").trim() };
}

/** Message affiché à l'ouverture d'une ligne illisible. */
export function texteLigneIllisible(raison) {
  return `Lecture impossible à l'import${raison ? ` (${raison})` : ""} : complétez les champs à la main. Aucun montant n'est inventé.`;
}

/** Libellé de l'onglet où la facture attribuée apparaît. */
export function ongletDestination(nature) {
  return nature === NATURE_ATTRIB_FRAIS_GENERAUX ? "Frais généraux" : "Factures de chantier";
}

/**
 * Bilan d'une attribution, affiché en tête de la liste.
 *  - marquage réussi : la facture a quitté la liste, elle est dans son onglet ;
 *  - marquage en échec : la facture EST enregistrée mais reste dans la liste —
 *    risque de doublon dit clairement, jamais caché.
 * @param {{ nature: string, nomFichier?: string, marquage: { erreur?: string } }} p
 * @returns {{ ton: "success"|"danger", texte: string }}
 */
export function texteResultatAttribution({ nature, nomFichier = "", marquage = {} } = {}) {
  const onglet = ongletDestination(nature);
  const quoi = nomFichier ? `« ${nomFichier} »` : "La facture";
  const suite = nature === NATURE_ATTRIB_FRAIS_GENERAUX ? "" : ", à rapprocher";
  if (marquage?.erreur) {
    return {
      ton: "danger",
      texte: `${quoi} est bien enregistrée (onglet « ${onglet} »${suite}), mais n'a pas pu être retirée de la liste « À attribuer » : ${marquage.erreur}. Ne l'attribuez pas une seconde fois : supprimez-la de cette liste.`,
    };
  }
  return { ton: "success", texte: `${quoi} est attribuée : elle est maintenant dans l'onglet « ${onglet} »${suite}.` };
}

/** Question de confirmation avant de retirer une ligne de la liste. */
export function texteConfirmationSuppression(ligne = {}) {
  const nom = String(ligne?.nom_fichier || "").trim() || "cette facture";
  return `Retirer « ${nom} » de la liste « À attribuer » ?\n\nÀ utiliser pour un doublon ou un fichier déposé par erreur. Aucune facture n'est enregistrée ; le PDF archivé reste conservé. Le même PDF pourra être réimporté plus tard.`;
}

/**
 * Écran de saisie d'UNE facture : plusieurs PDF déposés ressemblent à
 * plusieurs factures (un PDF = une facture), pas aux pages d'une seule.
 * Avant toute analyse, l'écran propose alors l'import groupé.
 *  - compte TOUS les fichiers de la saisie (déjà ajoutés + nouveaux) ;
 *  - les photos ne comptent pas (plusieurs pages d'une facture papier) ;
 *  - administrateurs seulement (comme l'import groupé) ;
 *  - `nbPdfRefuse` : nombre de PDF pour lequel l'utilisateur a répondu
 *    « c'est une seule facture » ; la question revient s'il en ajoute d'autres.
 * @param {{ fichiers?: any[], estAdmin?: boolean, nbPdfRefuse?: number }} p
 * @returns {{ proposer: boolean, nbPdf: number, pdf: any[] }}
 */
export function propositionImportGroupe({ fichiers = [], estAdmin = false, nbPdfRefuse = 0 } = {}) {
  const pdf = Array.from(fichiers || []).filter(estPdf);
  const nbPdf = pdf.length;
  const proposer = !!estAdmin && nbPdf > 1 && nbPdf > (Number(nbPdfRefuse) || 0);
  return { proposer, nbPdf, pdf };
}

/** Texte de l'encadré qui propose l'import groupé depuis l'écran d'une facture. */
export function texteProposition(nbPdf) {
  return `Vous avez déposé ${nbPdf} PDF. Un PDF = une facture : pour les importer chacune séparément, utilisez l'import groupé.`;
}

// ── Tâche 3 : attribution rapide ────────────────────────────────────────────
//
// 1. Proposition d'office sur chaque ligne, d'après les factures DÉJÀ
//    enregistrées (`factures`) du même fournisseur reconnu : toutes en frais
//    généraux → « Frais généraux · <catégorie de la dernière> » (même règle que
//    la catégorie proposée de la saisie unitaire : categorieProposee) ; toutes
//    de chantier → « Chantier ». Une suggestion : jamais appliquée sans clic.
// 2. Attribution groupée UNIQUEMENT en frais généraux : chaque facture passe
//    par l'enregistrement existant (enregistrerFactureFraisGeneraux : mêmes
//    contrôles, même refus de doublon), puis est marquée attribuée. Les
//    factures de chantier restent attribuées une par une (vérification BL).
// 3. Un avoir n'est jamais proposé ni sélectionnable.


export const PROPOSITION_CHANTIER = "chantier";
export const PROPOSITION_FRAIS_GENERAUX = "frais_generaux";

/** Ligne marquée doublon (fournisseur + n° déjà vus) : ni proposition, ni attribution groupée. */
export function estDoublon(ligne) {
  return !!(ligne && (ligne.doublon_facture_id || ligne.doublon_a_attribuer_id));
}

/**
 * Factures précédentes d'un fournisseur qui servent à la proposition : même
 * fournisseur, nature chantier ou frais généraux, avoirs exclus (un avoir ne
 * dit rien de la nature des factures).
 */
export function facturesPrecedentesFournisseur(fournisseurId, factures = []) {
  if (!fournisseurId) return [];
  return (factures || []).filter((f) => f && f.fournisseur_id === fournisseurId
    && f.type_document !== "avoir"
    && (f.nature === NAT_FACT_CHANTIER || f.nature === NAT_FACT_FG));
}

/**
 * Proposition d'attribution d'une ligne « À attribuer ».
 * @param {object} ligne ligne de `factures_a_attribuer`
 * @param {{ factures?: object[]|null, erreurFactures?: string|null, extraction?: object|null }} p
 *   factures : factures déjà enregistrées (id, fournisseur_id, nature,
 *   categorie_fg, type_document, numero, date_facture, created_at) ; null =
 *   pas encore lues.
 * @returns {{ type: "chantier"|"frais_generaux"|null, categorie: string|null, texte: string, raison: string|null }}
 *   type null : aucune proposition, `raison` dit pourquoi (jamais un silence).
 */
export function propositionAttribution(ligne = {}, { factures = null, erreurFactures = null, extraction = null } = {}) {
  const aucune = (raison) => ({ type: null, categorie: null, texte: `Pas de proposition : ${raison}`, raison });
  const l = ligne || {};
  if (estAttribuee(l)) return aucune("facture déjà attribuée.");
  if (detecterAvoir(l, extraction).avoir) return aucune("c'est un avoir (à saisir comme avoir, jamais comme facture).");
  if (estDepotSousTraitant(l) && l.etat_lecture === ETAT_EN_ATTENTE) return aucune("facture déposée par le sous-traitant, pas encore lue : cliquez « Lire la facture ».");
  if (l.etat_lecture !== ETAT_LUE) return aucune("lecture impossible, la facture est à compléter à la main.");
  if (estDoublon(l)) return aucune("doublon (même fournisseur et même n° qu'une autre facture).");
  if (!l.fournisseur_id) return aucune("fournisseur non reconnu.");
  // Déposée par le sous-traitant depuis son espace (chantiers sous-traités, tâche 13) :
  // c'est une facture de SON chantier, proposé à l'attribution (modifiable).
  if (estDepotSousTraitant(l)) {
    return { type: PROPOSITION_CHANTIER, categorie: null, raison: null,
      texte: "Proposé : Chantier, facture déposée par le sous-traitant pour son chantier" };
  }
  if (erreurFactures) return aucune(`factures précédentes de ce fournisseur non lues (${erreurFactures}).`);
  if (factures == null) return aucune("factures précédentes en cours de lecture.");
  const prec = facturesPrecedentesFournisseur(l.fournisseur_id, factures);
  if (!prec.length) return aucune("aucune facture précédente de ce fournisseur, à choisir.");
  const nbFg = prec.filter((f) => f.nature === NAT_FACT_FG).length;
  const nbCh = prec.length - nbFg;
  if (nbFg && nbCh) return aucune(`ce fournisseur a des factures de chantier (${nbCh}) et de frais généraux (${nbFg}), à choisir.`);
  if (nbCh) {
    return { type: PROPOSITION_CHANTIER, categorie: null, raison: null,
      texte: "Proposé : Chantier, d'après les factures précédentes de ce fournisseur" };
  }
  const cat = categorieProposee({ fournisseurId: l.fournisseur_id, factures: prec });
  if (!cat) return aucune("catégorie des factures précédentes illisible, à choisir.");
  return { type: PROPOSITION_FRAIS_GENERAUX, categorie: cat.categorie, raison: null,
    texte: `Proposé : Frais généraux · ${libelleCategorieFg(cat.categorie)}, d'après les factures précédentes de ce fournisseur` };
}

/**
 * La ligne peut-elle être cochée pour l'attribution GROUPÉE en frais généraux ?
 * Mêmes champs obligatoires que l'enregistrement existant (fournisseur, n°,
 * date, montant HT) : une ligne sans n° lu ou sans montant est exclue avec sa
 * raison (jamais de 0 ni de n° inventé). SEULES les lignes proposées
 * « Frais généraux » (fournisseur reconnu dont toutes les factures précédentes
 * sont des frais généraux) sont cochables : proposée « Chantier », première
 * facture d'un fournisseur, fournisseur mixte → une par une.
 * @returns {{ eligible: boolean, raison: string|null }}
 */
export function eligibiliteGroupeFg(ligne = {}, { proposition = null, extraction = null } = {}) {
  const non = (raison) => ({ eligible: false, raison });
  const l = ligne || {};
  if (estAttribuee(l)) return non("Déjà attribuée.");
  if (detecterAvoir(l, extraction).avoir) return non("Avoir : jamais attribué comme facture.");
  const dev = detecterDeviseLigne(l, extraction);
  if (dev.etrangere) return non(`${raisonDeviseNonGroupable(dev)}.`);
  if (l.etat_lecture !== ETAT_LUE) return non("Lecture impossible : à attribuer une par une (champs à compléter).");
  if (estDoublon(l)) return non("Doublon : à vérifier, puis « Supprimer » ou attribuer une par une.");
  if (!l.fournisseur_id) return non("Fournisseur non reconnu : à attribuer une par une (choisir ou créer le fournisseur).");
  if (!String(l.numero || "").trim()) return non("N° de facture non lu : à attribuer une par une (aucun n° inventé).");
  if (!DATE_ISO.test(String(l.date_facture || ""))) return non("Date de facture non lue : à attribuer une par une.");
  if (toNum(l.montant_ht) == null) return non("Montant HT non lu : à attribuer une par une (jamais 0 inventé).");
  if (proposition?.type === PROPOSITION_CHANTIER) return non("Proposée en Chantier : à attribuer une par une (rapprochement avec les BL).");
  if (proposition?.type === PROPOSITION_FRAIS_GENERAUX) return { eligible: true, raison: null };
  // Seules les lignes proposées « Frais généraux » se cochent : une erreur de
  // saisie groupée sortirait des achats de chantier des coûts chantier.
  const raison = String(proposition?.raison || "");
  if (/aucune facture précédente/.test(raison)) return non("Première facture de ce fournisseur : attribuez-la une par une.");
  if (/factures de chantier .* et de frais généraux/.test(raison)) return non("Fournisseur aux factures de chantier et de frais généraux : à attribuer une par une.");
  if (!proposition || /non lues|en cours de lecture/.test(raison)) return non("Factures précédentes du fournisseur non lues : nature inconnue, à attribuer une par une.");
  return non("Pas de proposition « Frais généraux » : à attribuer une par une.");
}

/**
 * Construit l'attribution groupée en frais généraux (récapitulatif affiché
 * avant confirmation, puis enregistrement) : la catégorie est celle proposée
 * pour chaque ligne, ou la catégorie unique choisie pour toutes.
 * @param {{ lignes: object[], propositions?: Record<string, object>, categorieUnique?: string,
 *           fournisseurs?: {id, nom}[] }} p
 * @returns {{ aEnregistrer: { ligne: object, categorie: string, facture: object }[],
 *             exclues: { ligne: object, raison: string }[] }}
 *   facture : valeurs passées telles quelles à enregistrerFactureFraisGeneraux.
 */
export function construireAttributionGroupeeFg({ lignes = [], propositions = {}, categorieUnique = "", fournisseurs = [] } = {}) {
  const aEnregistrer = [], exclues = [];
  const unique = categorieUnique && estCategorieFg(categorieUnique) ? categorieUnique : "";
  const vus = new Set();
  for (const l of lignes || []) {
    if (!l || vus.has(l.id)) continue;
    vus.add(l.id);
    const prop = propositions?.[l.id] || null;
    const e = eligibiliteGroupeFg(l, { proposition: prop });
    if (!e.eligible) { exclues.push({ ligne: l, raison: e.raison }); continue; }
    const categorie = unique || (prop?.type === PROPOSITION_FRAIS_GENERAUX && estCategorieFg(prop.categorie) ? prop.categorie : "");
    if (!categorie) { exclues.push({ ligne: l, raison: "Aucune catégorie proposée : choisissez une catégorie pour toutes, ou attribuez-la une par une." }); continue; }
    const nomRef = (fournisseurs || []).find((f) => f.id === l.fournisseur_id)?.nom || null;
    aEnregistrer.push({
      ligne: l,
      categorie,
      facture: {
        fournisseur_id: l.fournisseur_id,
        fournisseur_nom: nomRef || l.fournisseur_nom_lu || null,
        numero: String(l.numero).trim(),
        date_facture: l.date_facture,
        date_echeance: "",
        montant_ht: toNum(l.montant_ht),
        montant_tva: toNum(l.montant_tva),
        montant_ttc: toNum(l.montant_ttc),
        categorie_fg: categorie,
        notes: "",
        fichiers: Array.isArray(l.fichiers) ? l.fichiers.filter(Boolean) : [],
        extraction: null,
      },
    });
  }
  return { aEnregistrer, exclues };
}

/**
 * Complète la facture d'une attribution groupée avec la lecture complète
 * stockée à l'import (relue juste avant l'enregistrement) : lecture gardée
 * avec la facture (comme la saisie unitaire) et échéance lue, si valide.
 * N°, date et montants restent ceux affichés dans le récapitulatif.
 */
export function completerAvecLecture(facture = {}, extraction = null) {
  const ext = extraction && typeof extraction === "object" && !Array.isArray(extraction) ? extraction : null;
  const echeance = ext && DATE_ISO.test(String(ext.date_echeance || "")) ? ext.date_echeance : "";
  return { ...facture, extraction: ext, date_echeance: echeance };
}

export const RESULTAT_ENREGISTREE = "enregistree";
export const RESULTAT_ENREGISTREE_NON_RETIREE = "enregistree_non_retiree";
export const RESULTAT_REFUSEE = "refusee";

/**
 * Bilan final ligne par ligne d'une attribution groupée.
 * @param {{ ligne: object, statut: string, erreur?: string|null, factureId?: string }[]} resultats
 * @returns {{ enregistrees: number, nonRetirees: number, refusees: number, texte: string, ton: "success"|"warning"|"danger",
 *             lignes: { nom: string, numero: string, statut: string, texte: string, factureId: string|null }[] }}
 */
export function bilanAttributionGroupee(resultats = []) {
  let enregistrees = 0, nonRetirees = 0, refusees = 0;
  const lignes = (resultats || []).map((r) => {
    const nom = String(r?.ligne?.nom_fichier || "").trim() || "facture";
    const numero = String(r?.ligne?.numero || "").trim();
    let texte;
    if (r?.statut === RESULTAT_ENREGISTREE) { enregistrees++; texte = "enregistrée en frais généraux"; }
    else if (r?.statut === RESULTAT_ENREGISTREE_NON_RETIREE) {
      nonRetirees++;
      texte = `enregistrée en frais généraux, mais pas retirée de la liste (${r.erreur || "erreur inconnue"}) : ne l'attribuez pas une seconde fois, supprimez-la de la liste`;
    } else { refusees++; texte = `refusée : ${r?.erreur || "erreur inconnue"}`; }
    // factureId : facture créée (enregistrée, retirée ou non de la liste) —
    // sert au bouton « Chercher le paiement » du bilan (tâche 5). Jamais pour une refusée.
    const enregistree = r?.statut === RESULTAT_ENREGISTREE || r?.statut === RESULTAT_ENREGISTREE_NON_RETIREE;
    return { nom, numero, statut: r?.statut || RESULTAT_REFUSEE, texte, factureId: enregistree ? (r?.factureId || null) : null };
  });
  const total = lignes.length;
  const parts = [`${enregistrees + nonRetirees} / ${total} facture${total > 1 ? "s" : ""} enregistrée${enregistrees + nonRetirees > 1 ? "s" : ""} en frais généraux`];
  if (nonRetirees) parts.push(`${nonRetirees} restée${nonRetirees > 1 ? "s" : ""} dans la liste`);
  if (refusees) parts.push(`${refusees} refusée${refusees > 1 ? "s" : ""}`);
  const ton = refusees === total && total ? "danger" : (refusees || nonRetirees ? "warning" : "success");
  return { enregistrees, nonRetirees, refusees, texte: parts.join(" · "), ton, lignes };
}

/** Libellé du bouton d'attribution groupée. */
export function texteBoutonGroupe(n) {
  return `Attribuer ${n} facture${n > 1 ? "s" : ""} en frais généraux`;
}

// ── Factures déposées par un sous-traitant (projet Chantiers sous-traités, tâche 13) ──
//
// Le sous-traitant dépose sa facture depuis son espace : elle arrive dans cette
// même liste (origine « sous_traitant »), rattachée à lui (fournisseur) et au
// chantier qu'il a choisi (chantier_propose_id), lecture « en attente ». Profero
// la lit (« Lire la facture » : même lecture que l'import groupé), puis
// l'attribue par le circuit existant. Le fournisseur est CONNU (c'est lui) : la
// lecture ne le remplace jamais.

export const ORIGINE_SOUS_TRAITANT = "sous_traitant";
/** Colonnes ajoutées par la migration 20261212180000 (absentes tant qu'elle n'est pas appliquée). */
export const COLONNES_SOUS_TRAITANT = "origine, chantier_propose_id, sous_traitant_depot_id";

/** Facture déposée par un sous-traitant depuis son espace ? */
export function estDepotSousTraitant(ligne) {
  return !!ligne && ligne.origine === ORIGINE_SOUS_TRAITANT;
}

/** Facture du sous-traitant encore à lire (bouton « Lire la facture »). */
export function lectureDepotAFaire(ligne) {
  return estDepotSousTraitant(ligne) && !estAttribuee(ligne) && ligne.etat_lecture === ETAT_EN_ATTENTE;
}

/** Lecture de la liste en échec parce que les colonnes du sous-traitant n'existent pas encore. */
export function colonneSousTraitantAbsente(error) {
  if (!error) return false;
  const msg = String(error.message || "") + " " + String(error.details || "");
  if (!/\b(origine|chantier_propose_id|sous_traitant_depot_id)\b/.test(msg)) return false;
  const code = String(error.code || "");
  return code === "42703" || code === "PGRST204" || /does not exist|could not find|schema cache|n'existe pas/i.test(msg);
}

/**
 * Mention affichée sur la ligne : qui l'a déposée et pour quel chantier.
 * `nomChantier` : nom lu côté Profero (null si le chantier n'est plus trouvé).
 */
export function texteDepotSousTraitant(ligne = {}, nomChantier = null) {
  if (!estDepotSousTraitant(ligne)) return null;
  const qui = String(ligne.saisi_par || "").trim() || "le sous-traitant";
  const chantier = ligne.chantier_propose_id
    ? (nomChantier ? `chantier « ${nomChantier} »` : "chantier introuvable (supprimé ou renommé ?)")
    : "chantier non précisé";
  return `Déposée depuis son espace par ${qui} · ${chantier}`;
}

/**
 * Mise à jour d'une facture du sous-traitant après sa lecture : mêmes règles
 * que l'import groupé (ligneAAttribuer : illisible → champs vides, jamais 0),
 * SAUF le fournisseur, qui reste le sous-traitant qui l'a déposée.
 * @returns {object} colonnes à mettre à jour
 */
export function majLectureDepot({ ligne = {}, lecture = null, erreurLecture = null, tvaLue = "", fournisseurNomLu = "", doublons = null } = {}) {
  const base = ligneAAttribuer({
    nomFichier: ligne.nom_fichier, empreinte: ligne.empreinte_sha256,
    chemin: Array.isArray(ligne.fichiers) && ligne.fichiers[0] ? ligne.fichiers[0] : "",
    lecture, erreurLecture, fournisseur: ligne.fournisseur_id ? { id: ligne.fournisseur_id } : null,
    fournisseurNomLu, tvaLue, doublons,
  });
  return {
    etat_lecture: base.etat_lecture,
    raison_illisible: base.raison_illisible,
    extraction: base.extraction,
    fournisseur_nom_lu: base.fournisseur_nom_lu || ligne.fournisseur_nom_lu || null,
    tva_lue: base.tva_lue,
    numero: base.numero,
    date_facture: base.date_facture,
    montant_ht: base.montant_ht,
    montant_tva: base.montant_tva,
    montant_ttc: base.montant_ttc,
    doublon_facture_id: base.doublon_facture_id,
    doublon_a_attribuer_id: base.doublon_a_attribuer_id,
  };
}

/** Type MIME d'un fichier archivé, d'après son extension (PDF par défaut, comme l'import groupé). */
export function mimeFichierArchive(chemin) {
  const ext = (String(chemin || "").toLowerCase().match(/\.([a-z0-9]{1,5})$/) || [])[1];
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return "application/pdf";
}
