// src/Portail/portailVue.mjs — logique PURE de l'espace client (aucun accès Supabase,
// aucune horloge). Les données arrivent en paramètre : voir PortailClient.jsx.
// Tout le vocabulaire est celui du CLIENT : pas de « balle », pas de « bloquée ».

export const POPULATION_CLIENT = "client_invest";

const ETAPES = Object.freeze([
  ["signature", "Signature de la mission"], ["collecte", "Collecte de vos informations"],
  ["documents", "Vos documents"], ["analyse", "Analyse de votre situation"],
  ["strategie", "Stratégie d'investissement"], ["recherche", "Recherche de biens"],
  ["opportunites", "Opportunités"], ["financement", "Financement"],
  ["structuration", "Structuration"], ["acquisition", "Acquisition"], ["suivi", "Suivi"],
]);
const ORDRE = Object.freeze(Object.fromEntries(ETAPES.map(([cle], i) => [cle, i])));
const LIBELLE = Object.freeze(Object.fromEntries(ETAPES));
/** Rang d'une étape dans le parcours ; une clé inconnue passe en dernier. */
export const ordreEtape = (cle) => ORDRE[cle] ?? 99;

/** Libellé client d'une étape ; une clé inconnue reste lisible (jamais vide). */
export const libelleEtape = (cle) => LIBELLE[cle] ?? (cle ? String(cle).replace(/_/g, " ") : "Étape");

const STATUT_ETAPE = Object.freeze({
  a_venir: ["À venir", "neutre"], en_cours: ["En cours", "actif"], en_attente: ["En attente", "attente"],
  bloquee: ["En attente", "attente"], terminee: ["Terminée", "fait"], non_applicable: ["Sans objet", "neutre"],
});
/** [libellé, ton] ; un statut inconnu s'affiche tel quel, jamais comme « terminé ». */
export const statutEtape = (s) => STATUT_ETAPE[s] ?? [s ? String(s) : "—", "neutre"];

export const LETTRE = Object.freeze({ a_emettre: "En préparation", envoyee: "Envoyée", signee: "Signée" });
export const STATUT_DOSSIER = Object.freeze({ ouvert: "Ouvert", actif: "En cours", suspendu: "En pause", clos: "Terminé", abandonne: "Arrêté" });

/** Claim posée par le hook d'accès dans le jeton ; null si le jeton est illisible. */
export function populationDuJeton(accessToken) {
  try {
    const charge = String(accessToken || "").split(".")[1];
    if (!charge) return null;
    const b64 = charge.replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    const bytes = Uint8Array.from(json, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes))?.profero_population ?? null;
  } catch { return null; }
}

// Petits mots de liaison laissés en minuscules au milieu d'un nom (« LEO ET LEA » → « Leo et Lea »).
const LIAISONS = new Set(["et", "de", "du", "des", "la", "le", "les", "d", "l"]);
const capitale = (m) => m.charAt(0).toLocaleUpperCase("fr-FR") + m.slice(1).toLocaleLowerCase("fr-FR");

/**
 * Prénom (ou nom) mis en forme pour l'affichage : « FRANÇOIS » → « François », « JEAN-BAPTISTE » →
 * « Jean-Baptiste », « LEO et LEA » → « Leo et Lea », « jean d'ormesson » → « Jean d'Ormesson ».
 *   - nom saisi tout en majuscules ou tout en minuscules : chaque morceau prend une capitale, sauf les
 *     petits mots de liaison (et, de, du, la…) au milieu du nom ;
 *   - nom en casse mixte : seuls les morceaux tout en majuscules (2 lettres et plus) sont retouchés ; un
 *     morceau déjà en minuscules ou en casse mixte (« et », « McKenzie ») est gardé tel que saisi ;
 *   - un mot qui contient un chiffre (« CGP49 ») et une initiale isolée restent tels quels.
 * Ne vide jamais un nom : un résultat vide rend le texte d'origine (espaces superflus retirés).
 */
export function nomAffiche(brut) {
  const propre = String(brut ?? "").trim().replace(/\s+/g, " ");
  if (!propre) return "";
  const toutBas = propre === propre.toLocaleLowerCase("fr-FR");
  const toutHaut = propre === propre.toLocaleUpperCase("fr-FR");
  const uniforme = toutBas || toutHaut;
  let rang = 0; // rang du morceau de lettres dans le nom (le premier prend toujours une capitale)
  const morceau = (m) => {
    const premier = rang++ === 0;
    const bas = m.toLocaleLowerCase("fr-FR");
    const haut = m.toLocaleUpperCase("fr-FR");
    if (m.length === 1) return premier && haut.length === 1 ? haut : m; // initiale
    if (m === haut) return !premier && LIAISONS.has(bas) ? bas : capitale(m);
    if (m === bas && uniforme) return !premier && LIAISONS.has(bas) ? bas : capitale(m);
    return m; // minuscules dans un nom mixte, ou casse mixte : saisie volontaire
  };
  const res = propre.split(" ").map((mot) => (/\d/.test(mot) ? (rang++, mot) : mot.replace(/\p{L}+/gu, morceau))).join(" ");
  return res.trim() || propre;
}

export function bonjour(client) {
  const nom = nomAffiche(client?.prenom) || nomAffiche(client?.nom);
  return nom ? `Bonjour ${nom}` : "Bonjour";
}

export function etapesTriees(etapes = []) {
  return [...etapes].sort((a, b) => ordreEtape(a.etape) - ordreEtape(b.etape)).map((e) => {
    const [libelle, ton] = statutEtape(e.statut);
    return { id: e.id, cle: e.etape, titre: libelleEtape(e.etape), statut: libelle, ton, debut: e.date_debut ?? null, fin: e.date_fin ?? null };
  });
}

/**
 * Tâches : « non_concerne » (sans objet pour le client) est écartée, c'est le seul filtre.
 * À faire d'abord (échéance croissante, sans échéance en dernier), puis terminées.
 */
export function tachesClient(taches = [], aujourdhui) {
  const garde = taches.filter((t) => t.status !== "non_concerne");
  const vue = (t) => ({ id: t.id, titre: t.action_title || "Tâche", etape: t.step_label || null, echeance: t.due_date ?? null,
    faite: t.status === "fait", enRetard: t.status !== "fait" && !!t.due_date && !!aujourdhui && String(t.due_date) < aujourdhui });
  const parDate = (a, b) => String(a.echeance || "9999").localeCompare(String(b.echeance || "9999"));
  const v = garde.map(vue);
  return { aFaire: v.filter((t) => !t.faite).sort(parDate), terminees: v.filter((t) => t.faite).sort((a, b) => parDate(b, a)) };
}

/**
 * Chargement d'une section : une ERREUR n'est jamais présentée comme « vide ».
 * `reponse` = { data, error } tel que rendu par supabase-js.
 */
export function etatSection(reponse) {
  if (!reponse || reponse.error) return { etat: "erreur", lignes: [] };
  const lignes = Array.isArray(reponse.data) ? reponse.data : [];
  return { etat: lignes.length ? "ok" : "vide", lignes };
}

export const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");

/**
 * Demande de changement de téléphone du client (section « telephone » de la vue portail_reponses).
 * Le numéro saisi attend la validation du conseiller : la fiche garde l'ancien numéro jusque-là.
 * @param reponse  { statut, donnees: { telephone }, traite_le, note_traitement } ou absent
 * @returns null (aucune demande) | { ton: "attente" | "valide" | "refuse" | "inconnu", texte }
 */
export function etatDemandeTelephone(reponse) {
  if (!reponse || typeof reponse !== "object") return null;
  const numero = String(reponse.donnees?.telephone || "").trim();
  const le = reponse.traite_le ? ` le ${dateFr(reponse.traite_le)}` : "";
  const motif = String(reponse.note_traitement || "").trim();
  if (reponse.statut === "soumis") {
    return { ton: "attente", texte: `Votre nouveau numéro${numero ? ` (${numero})` : ""} est en cours de vérification par votre conseiller. En attendant, votre conseiller garde votre numéro actuel.` };
  }
  if (reponse.statut === "valide") return { ton: "valide", texte: `Votre nouveau numéro${numero ? ` (${numero})` : ""} a été vérifié et enregistré${le}.` };
  if (reponse.statut === "refuse") {
    return { ton: "refuse", texte: `Votre conseiller n'a pas retenu le numéro${numero ? ` ${numero}` : ""}${le}${motif ? ` : « ${motif} »` : "."} Votre numéro actuel est conservé. Vous pouvez saisir un autre numéro ou contacter votre conseiller.` };
  }
  return { ton: "inconnu", texte: `Votre demande de changement de numéro est enregistrée (statut : ${reponse.statut ? String(reponse.statut) : "inconnu"}). Contactez votre conseiller pour en savoir plus.` };
}

/** Lien d'invitation / de réinitialisation : ?token_hash=…&type=invite|recovery. null sinon. */
export function lireLienInvitation(search) {
  try {
    const p = new URLSearchParams(search || "");
    const tokenHash = p.get("token_hash");
    const type = p.get("type");
    return tokenHash && (type === "invite" || type === "recovery") ? { tokenHash, type } : null;
  } catch { return null; }
}

export const MOT_DE_PASSE_MIN = 8;
/** Message d'erreur du choix du mot de passe, ou "" s'il est valide. */
export function validerMotDePasse(mdp, confirmation) {
  if (String(mdp || "").length < MOT_DE_PASSE_MIN) return `Le mot de passe doit contenir au moins ${MOT_DE_PASSE_MIN} caractères.`;
  if (mdp !== confirmation) return "Les deux mots de passe ne sont pas identiques.";
  return "";
}
