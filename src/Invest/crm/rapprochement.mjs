// src/Invest/crm/rapprochement.mjs — reconnaître la même personne écrite de
// deux façons (téléphone, e-mail), pour éviter les doublons dans le CRM.
//
// Opportunités investisseurs, tâche 4 (correctif de la recherche de client
// existant à la conversion d'un prospect) ; servira aussi en phase 4
// (tâche 14 : rapprochement commun prospects / clients / intérêts). Générique :
// un « contact » est n'importe quel objet portant `telephone` et/ou `email`.
//
// Module pur : aucune base, aucune horloge, aucun effet de bord.

/**
 * Téléphone ramené à une forme unique, pour comparaison.
 *  - on ne garde que les chiffres ;
 *  - préfixe international français (+33, 0033, avec ou sans « (0) ») → 0 ;
 *  - numéro français → 10 chiffres commençant par 0 ;
 *  - autre numéro (étranger, incomplet) → chiffres bruts ;
 *  - vide ou sans chiffre → null.
 */
export function normaliserTelephone(valeur) {
  if (valeur === null || valeur === undefined) return null;
  const brut = String(valeur).trim();
  if (!brut) return null;
  let chiffres = brut.replace(/\D/g, "");
  if (!chiffres) return null;

  // Indicatif international : « 00 » ou « + » suivi de 33.
  const international = brut.startsWith("+") || chiffres.startsWith("00");
  if (chiffres.startsWith("00")) chiffres = chiffres.slice(2);
  if (international && chiffres.startsWith("33")) {
    let national = chiffres.slice(2);
    // « +33 (0)6 … » : le 0 entre parenthèses ne doit pas être doublé.
    if (national.length === 10 && national.startsWith("0")) national = national.slice(1);
    if (national.length === 9) return `0${national}`;
    return chiffres; // indicatif 33 mais longueur inattendue : chiffres bruts
  }
  // Numéro étranger, ou numéro national (« 06 12 34 56 78 » → 0612345678) :
  // chiffres seulement, sans rien deviner de plus.
  return chiffres;
}

/** E-mail sans espaces autour, en minuscules ; vide → null. */
export function normaliserEmail(valeur) {
  if (valeur === null || valeur === undefined) return null;
  const e = String(valeur).trim().toLowerCase();
  return e || null;
}

/**
 * Deux contacts désignent-ils la même personne ? Vrai si l'e-mail normalisé
 * OU le téléphone normalisé sont identiques (et non vides).
 */
export function memeContact(a, b) {
  if (!a || !b) return false;
  const ea = normaliserEmail(a.email);
  const eb = normaliserEmail(b.email);
  if (ea && eb && ea === eb) return true;
  const ta = normaliserTelephone(a.telephone);
  const tb = normaliserTelephone(b.telephone);
  return !!(ta && tb && ta === tb);
}

/**
 * Motif pour un `ilike` exact (insensible à la casse, sans joker) :
 * `%`, `_` et `\` sont échappés.
 */
export function motifIlikeExact(valeur) {
  return String(valeur ?? "").replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Premier contact de la liste dont le téléphone normalisé est le même. */
export function trouverParTelephone(contacts, telephone) {
  const cible = normaliserTelephone(telephone);
  if (!cible || !Array.isArray(contacts)) return null;
  return contacts.find((c) => normaliserTelephone(c?.telephone) === cible) || null;
}

// ─── Tâche 14 : rapprochement commun prospects / clients / intérêts ──────────

/**
 * Nom ou prénom ramené à une forme unique : minuscules, sans accents, tirets,
 * apostrophes et ponctuation remplacés par des espaces, espaces compactés.
 * Vide → null.
 */
export function normaliserNom(valeur) {
  if (valeur === null || valeur === undefined) return null;
  const n = String(valeur)
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return n || null;
}

/** Clé « nom + prénom » comparable ; null si l'un des deux manque (trop vague). */
export function cleNomPrenom(contact) {
  const nom = normaliserNom(contact?.nom);
  const prenom = normaliserNom(contact?.prenom);
  return nom && prenom ? { nom, prenom } : null;
}

/** Même nom et même prénom (l'ordre nom / prénom inversé à la saisie est toléré). */
export function memeNomPrenom(a, b) {
  const ka = cleNomPrenom(a);
  const kb = cleNomPrenom(b);
  if (!ka || !kb) return false;
  return (ka.nom === kb.nom && ka.prenom === kb.prenom) || (ka.nom === kb.prenom && ka.prenom === kb.nom);
}

export const RAISONS_RAPPROCHEMENT = Object.freeze({ email: "Même e-mail", telephone: "Même téléphone", nom: "Même nom et prénom" });
const RANG = Object.freeze({ email: 1, telephone: 2, nom: 3 });

/**
 * Candidats déjà connus pour une personne saisie. `prospects` et `clients` sont
 * des lignes déjà lues (le module ne lit rien). Chaque candidat porte ses
 * raisons (e-mail, téléphone, nom) et un rang : 1 = même e-mail, 2 = même
 * téléphone, 3 = même nom + prénom (la meilleure raison l'emporte). Classement :
 * rang, puis nombre de raisons (plus = mieux), puis client avant prospect.
 * Un prospect déjà converti (converted_client_id) reste proposé : c'est à
 * l'écran de l'indiquer.
 */
export function chercherCandidats(saisie, { prospects = [], clients = [] } = {}) {
  const candidats = [];
  const examiner = (type, ligne) => {
    if (!ligne?.id) return;
    const raisons = [];
    const ea = normaliserEmail(saisie?.email), eb = normaliserEmail(ligne.email);
    if (ea && eb && ea === eb) raisons.push("email");
    const ta = normaliserTelephone(saisie?.telephone), tb = normaliserTelephone(ligne.telephone);
    if (ta && tb && ta === tb) raisons.push("telephone");
    if (memeNomPrenom(saisie, ligne)) raisons.push("nom");
    if (!raisons.length) return;
    candidats.push({
      type, id: ligne.id, nom: ligne.nom || "", prenom: ligne.prenom || "", email: ligne.email || "", telephone: ligne.telephone || "",
      raisons, rang: Math.min(...raisons.map((r) => RANG[r])),
    });
  };
  for (const c of clients || []) examiner("client", c);
  for (const p of prospects || []) { if (p?.is_deleted !== true) examiner("prospect", p); }
  return candidats.sort((x, y) => x.rang - y.rang || y.raisons.length - x.raisons.length || (x.type === y.type ? 0 : x.type === "client" ? -1 : 1));
}
