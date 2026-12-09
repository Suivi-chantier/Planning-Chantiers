// ─────────────────────────────────────────────────────────────────────────────
// passerellesInvestRenovation — règles du projet « Passerelles Invest ↔
// Rénovation », lot 1 : une même personne des deux côtés.
// (docs/project/PASSERELLES-INVEST-RENOVATION-COMPTE-RENDU.md)
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// lignes, la date et l'auteur arrivent en paramètre. Façade front :
// passerellesInvestRenovation.js.
//
// Contenu :
//   1. lireInterrupteurPasserelles() / passerellesVisiblesPour() :
//      l'interrupteur des Réglages (planning_config
//      « passerelles_invest_renovation »), 3 positions : « coupe », « admin »
//      (tests), « tous ». Absent ou illisible → COUPÉ. Coupé, l'application
//      se comporte comme avant.
//   2. ressemblancesClientsRenovation() : clients Rénovation qui RESSEMBLENT
//      à une personne (même e-mail, même téléphone, même nom). Rien n'est
//      rapproché automatiquement : la liste est proposée, le lien se pose
//      après un clic.
//   3. rechercherClientsRenovation() : recherche libre « Lier un client
//      Rénovation existant ».
//   4. ficheRenovationDepuisInvest() : pré-remplissage de la fiche client
//      Rénovation depuis un client Invest, « en son nom » ou « via une
//      société ». Rien n'est deviné : un client Invest sans prénom (couple
//      « LÉO et LÉA ») laisse le prénom vide, à saisir.
//   5. prospectDepuisClientRenovation() : prospect Invest pré-rempli depuis
//      une fiche client Rénovation, SANS responsable (colonne « À attribuer »),
//      source « Client Rénovation », provenance gardée dans `donnees`.
//   6. operationsDesClientsRenovation() : opérations et chantiers des clients
//      Rénovation liés, avec les statuts EXISTANTS (statutsChantier.mjs).
//
// Les règles de la fiche client (champs obligatoires) ne sont PAS copiées
// ici : elles restent dans reglesSaisieProgbat.mjs, lues par le formulaire.
// ─────────────────────────────────────────────────────────────────────────────
import { normaliserEmail, normaliserTelephone, normaliserNom } from "../Invest/crm/rapprochement.mjs";
import { statutOperation, statutAffiche, clientEffectif } from "../Renovation/statutsChantier.mjs";
import { estChantierArchive } from "../Renovation/chantierActif.mjs";

const txt = (v) => (v == null ? "" : String(v).trim());
const memeId = (a, b) => a != null && b != null && String(a) === String(b);

// ─── 1. Interrupteur (3 positions, décision Q6) ──────────────────────────────
export const CLE_PASSERELLES = "passerelles_invest_renovation";

/**
 * Décision Q6 de François : fonction livrée coupée, ouverte d'abord aux
 * administrateurs pour les tests, puis à tout le monde.
 */
export const MODES_PASSERELLES = Object.freeze([
  Object.freeze({ id: "coupe", label: "Coupé" }),
  Object.freeze({ id: "admin", label: "Admins seulement (tests)" }),
  Object.freeze({ id: "tous", label: "Tout le monde" }),
]);
const MODES_VALIDES = MODES_PASSERELLES.map((m) => m.id);

/**
 * Position de l'interrupteur. `mode` reconnu → ce mode ; ancienne valeur
 * `actif: true` sans mode → « tous » ; tout le reste (absent, illisible,
 * mode inconnu) → « coupe ».
 */
export function modePasserelles(valeur) {
  const v = valeur && typeof valeur === "object" && !Array.isArray(valeur) ? valeur : {};
  if (v.mode !== undefined && v.mode !== null) return MODES_VALIDES.includes(v.mode) ? v.mode : "coupe";
  return v.actif === true ? "tous" : "coupe";
}

/**
 * Lecture tolérante. → { mode, actif, responsableTransmissionsId, modifiePar, modifieLe }
 * `actif` : vrai dès que la fonction est ouverte à quelqu'un (admin ou tous).
 */
export function lireInterrupteurPasserelles(valeur) {
  const v = valeur && typeof valeur === "object" && !Array.isArray(valeur) ? valeur : {};
  const mode = modePasserelles(v);
  return {
    mode,
    actif: mode !== "coupe",
    responsableTransmissionsId: txt(v.responsable_transmissions_id) || null,
    modifiePar: txt(v.modifie_par) || null,
    modifieLe: txt(v.modifie_le) || null,
  };
}

/**
 * Administrateur au sens déjà en place dans l'application : rôle « admin »
 * (ou « super_admin », même normalisation que les accès Invest). Aucune
 * nouvelle règle de droits.
 */
export function estAdminProfil(profil) {
  const r = txt(profil?.role).toLowerCase().replace(/\s+/g, "_");
  return r === "admin" || r === "super_admin";
}

/** Les passerelles sont-elles visibles pour cet utilisateur ? coupe → non ; admin → admins ; tous → oui. */
export function passerellesVisiblesPour(reglage, { estAdmin = false } = {}) {
  const mode = reglage && typeof reglage === "object" && MODES_VALIDES.includes(reglage.mode) ? reglage.mode : modePasserelles(reglage);
  if (mode === "tous") return true;
  if (mode === "admin") return estAdmin === true;
  return false;
}

/**
 * Valeur à enregistrer. `actif` reste écrit (vrai seulement pour « tous »)
 * pour qu'une ancienne lecture ne montre jamais la fonction à tous en mode
 * test. Le responsable des transmissions (lot 2) est conservé. `le` : date
 * ISO fournie par l'appelant (aucune horloge ici).
 */
export function valeurInterrupteurPasserelles({ mode, responsableTransmissionsId = null, auteur = "", le = null } = {}) {
  const m = MODES_VALIDES.includes(mode) ? mode : "coupe";
  return {
    mode: m,
    actif: m === "tous",
    responsable_transmissions_id: txt(responsableTransmissionsId) || null,
    modifie_par: txt(auteur) || null,
    modifie_le: txt(le) || null,
  };
}

// ─── 2. Ressemblances parmi les clients Rénovation ──────────────────────────
export const RAISONS_RESSEMBLANCE = Object.freeze({
  email: "même e-mail",
  telephone: "même téléphone",
  nom: "même nom",
});
const RANG = Object.freeze({ email: 1, telephone: 2, nom: 3 });

/** Mots d'un texte normalisé (minuscules, sans accents ni ponctuation). */
const mots = (v) => (normaliserNom(v) || "").split(" ").filter(Boolean);

/**
 * Le nom de la personne apparaît-il sur la fiche Rénovation ? Nom de famille
 * (particulier), ou nom présent comme mot entier dans le nom du contact ou la
 * raison sociale (société). Le prénom n'est pas exigé : des clients Invest
 * sont des couples sans prénom.
 */
function memeNom(personne, client) {
  const cible = normaliserNom(personne?.nom);
  if (!cible) return false;
  const motsCible = cible.split(" ");
  if (normaliserNom(client?.nom) === cible) return true;
  for (const champ of ["contact_nom", "raison_sociale"]) {
    const m = mots(client?.[champ]);
    if (m.length && motsCible.every((x) => m.includes(x))) return true;
  }
  return false;
}

/**
 * Clients Rénovation qui ressemblent à `personne` ({ nom, prenom, email,
 * telephone }). `clients` : lignes déjà lues (non archivées). `exclureIds` :
 * fiches à ne pas proposer (déjà liées à cette personne).
 * → [{ client, raisons: ["email", …], libelle: "même e-mail, même nom", rang }]
 * Classement : meilleure raison (e-mail, téléphone, nom), puis nombre de raisons.
 */
export function ressemblancesClientsRenovation(personne, clients = [], { exclureIds = [] } = {}) {
  const exclus = new Set((exclureIds || []).map(String));
  const email = normaliserEmail(personne?.email);
  const tel = normaliserTelephone(personne?.telephone);
  const sortie = [];
  for (const c of Array.isArray(clients) ? clients : []) {
    if (!c?.id || exclus.has(String(c.id)) || c.archive_le) continue;
    const raisons = [];
    if (email && normaliserEmail(c.email) === email) raisons.push("email");
    if (tel && normaliserTelephone(c.telephone) === tel) raisons.push("telephone");
    if (memeNom(personne, c)) raisons.push("nom");
    if (!raisons.length) continue;
    sortie.push({
      client: c,
      raisons,
      libelle: raisons.map((r) => RAISONS_RESSEMBLANCE[r]).join(", "),
      rang: Math.min(...raisons.map((r) => RANG[r])),
    });
  }
  return sortie.sort((a, b) => a.rang - b.rang || b.raisons.length - a.raisons.length);
}

// ─── 3. Recherche libre ──────────────────────────────────────────────────────
/**
 * Clients Rénovation dont le nom, prénom, raison sociale, contact, e-mail,
 * téléphone ou ville contiennent TOUS les mots tapés (casse et accents
 * ignorés). Texte vide → [] (on ne liste pas tout le fichier d'office).
 */
export function rechercherClientsRenovation(texte, clients = [], { limite = 30 } = {}) {
  const termes = mots(texte);
  if (!termes.length) return [];
  const sortie = [];
  for (const c of Array.isArray(clients) ? clients : []) {
    if (!c?.id || c.archive_le) continue;
    const foin = [c.nom, c.prenom, c.raison_sociale, c.contact_nom, c.email, c.ville]
      .map((v) => normaliserNom(v) || "").join(" ")
      + " " + (normaliserTelephone(c.telephone) || "");
    if (termes.every((t) => foin.includes(t))) sortie.push(c);
    if (sortie.length >= limite) break;
  }
  return sortie;
}

/**
 * Une fiche Rénovation peut-elle être liée à ce client Invest ? Une fiche
 * déjà liée à UN AUTRE client Invest ne l'est pas d'office : il faut d'abord
 * la délier (choix explicite, jamais un écrasement silencieux).
 * → { possible, raison }
 */
export function liaisonPossible(clientRenovation, investClientId) {
  const lie = txt(clientRenovation?.invest_client_id);
  if (!lie) return { possible: true, raison: "" };
  if (memeId(lie, investClientId)) return { possible: false, raison: "Déjà liée à ce client." };
  return { possible: false, raison: "Déjà liée à un autre client Invest : la délier d'abord depuis la fiche de cet investisseur." };
}

// ─── 4. Pré-remplissage de la fiche client Rénovation ───────────────────────
export const MODES_CREATION = Object.freeze([
  Object.freeze({ id: "en_son_nom", label: "En son nom" }),
  Object.freeze({ id: "via_societe", label: "Via une société" }),
]);

/**
 * Fiche client Rénovation pré-remplie depuis un client Invest.
 *  - « en_son_nom »  : particulier ; nom, prénom, e-mail, téléphone repris.
 *  - « via_societe » : société ; raison sociale et adresse À SAISIR ; nom du
 *    contact = prénom + nom du client Invest ; e-mail et téléphone repris.
 * Jamais deviné : un prénom absent reste vide (le formulaire l'exige pour un
 * particulier et le dit). L'adresse de facturation n'existe pas côté Invest :
 * elle reste à saisir. Mode inconnu → null.
 */
export function ficheRenovationDepuisInvest(clientInvest, mode) {
  const c = clientInvest || {};
  const commun = { email: txt(c.email), telephone: txt(c.telephone), pays: "France" };
  if (mode === "en_son_nom") {
    return { type: "particulier", nom: txt(c.nom), prenom: txt(c.prenom), raison_sociale: "", contact_nom: "", ...commun };
  }
  if (mode === "via_societe") {
    return { type: "societe", nom: "", prenom: "", raison_sociale: "", contact_nom: [txt(c.prenom), txt(c.nom)].filter(Boolean).join(" "), ...commun };
  }
  return null;
}

// ─── 5. Prospect Invest depuis une fiche client Rénovation ──────────────────
export const SOURCE_CLIENT_RENOVATION = "Client Rénovation";
export const TYPE_PROVENANCE_RENOVATION = "client_renovation";

/**
 * Prospect Invest pré-rempli (ligne `invest_prospects`). Décision de
 * François (Q12) : AUCUN responsable → colonne « À attribuer ». La fiche
 * Rénovation d'origine est mémorisée dans `donnees.provenance` (pas de
 * nouvelle colonne). Société : raison sociale dans `societe`, nom du contact
 * dans `nom` tel quel (jamais découpé en nom / prénom).
 */
export function prospectDepuisClientRenovation(client, { auteur = "" } = {}) {
  const c = client || {};
  const societe = c.type === "societe";
  const adresse = [txt(c.adresse), txt(c.adresse_complement)].filter(Boolean).join(", ");
  const qui = txt(auteur) || "Profero";
  return {
    nom: societe ? txt(c.contact_nom) : txt(c.nom),
    prenom: societe ? "" : txt(c.prenom),
    societe: societe ? txt(c.raison_sociale) : "",
    email: txt(c.email),
    telephone: txt(c.telephone),
    adresse,
    code_postal: txt(c.code_postal),
    ville: txt(c.ville),
    pays: txt(c.pays),
    source: SOURCE_CLIENT_RENOVATION,
    responsable: "",
    statut: "nouveau",
    commentaire: "Proposé à Invest depuis la fiche client Rénovation.",
    donnees: { provenance: { type: TYPE_PROVENANCE_RENOVATION, client_renovation_id: c.id ? String(c.id) : null } },
    created_by: qui,
    updated_by: qui,
    is_deleted: false,
  };
}

/** Le prospect vient-il de cette fiche Rénovation ? */
export function prospectVientDuClient(prospect, clientRenovationId) {
  const p = prospect?.donnees?.provenance;
  return !!p && p.type === TYPE_PROVENANCE_RENOVATION && memeId(p.client_renovation_id, clientRenovationId);
}

// ─── 6. Opérations et chantiers des clients Rénovation liés ─────────────────
/**
 * Opérations où apparaît l'un des clients `clientIds` : client de
 * l'opération, ou client propre d'un chantier (« client effectif », règle
 * existante de statutsChantier.mjs). Lecture seule ; statuts existants :
 *  - opération : statutOperation() sur TOUS ses chantiers non archivés (le
 *    même statut que la page Opérations) ;
 *  - chantier  : statutAffiche() (même libellé que la page Chantiers).
 * Seuls les chantiers dont le client effectif est l'un des clients liés sont
 * listés. Opérations et chantiers archivés écartés.
 * → [{ operation, clientId, statut, chantiers: [{ chantier, statut }] }]
 */
export function operationsDesClientsRenovation({ clientIds = [], operations = [], chantiers = [] } = {}) {
  const ids = new Set((clientIds || []).filter(Boolean).map(String));
  if (!ids.size) return [];
  const actifs = (Array.isArray(chantiers) ? chantiers : []).filter((c) => c && !estChantierArchive(c));
  const sortie = [];
  for (const op of Array.isArray(operations) ? operations : []) {
    if (!op?.id || op.archive_le) continue;
    const ceux = actifs.filter((c) => memeId(c.operation_id, op.id));
    const lies = ceux.filter((c) => ids.has(String(clientEffectif(c, op).valeur || "")));
    const opLiee = op.client_id != null && ids.has(String(op.client_id));
    if (!opLiee && !lies.length) continue;
    sortie.push({
      operation: op,
      clientId: opLiee ? String(op.client_id) : String(clientEffectif(lies[0], op).valeur),
      statut: statutOperation(ceux),
      chantiers: lies.map((c) => ({ chantier: c, statut: statutAffiche(c) })),
    });
  }
  return sortie.sort((a, b) => String(a.operation.nom || "").localeCompare(String(b.operation.nom || ""), "fr"));
}
