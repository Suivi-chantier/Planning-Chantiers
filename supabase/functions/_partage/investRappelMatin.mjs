// supabase/functions/_partage/investRappelMatin.mjs — Rappel du matin des
// commerciaux Invest (projet docs/projets/crm-rigueur-commerciaux.md, tâche 5).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Le
// jour (« AAAA-MM-JJ », heure de Paris) et les données arrivent en paramètre.
// Partagé tel quel par :
//   - Deno : fonction Edge invest-rappel-matin (envoi push + e-mail) ;
//   - Node : scripts/verif-invest-rappel-matin.mjs.
//
// Même chiffre = même service : les comptes viennent de journeeConseiller
// (_partage/prospectionSuivi.mjs), la fonction qui remplit « Ma journée » :
//   - « actions du jour » = bloc « Aujourd'hui » (prochaine action ou RDV
//     datés d'aujourd'hui) ;
//   - « en retard »       = bloc « En retard » (prochaine action dépassée dès
//     le 1er jour, ou absente) — exactement la file « À mettre à jour »
//     (fileMiseAJourCommercial) ;
//   - rapprochement prospect ↔ commercial : cleConseiller / memeConseiller.
//
// Une impossibilité reste visible : liste des prospects illisible, ou
// commercial sans nom → statut « impossible », AUCUN envoi (jamais un
// « 0 retard » qui n'a pas pu être calculé).

import { journeeConseiller, cleConseiller, ROLE_MISE_A_JOUR } from "./prospectionSuivi.mjs";

/** Rôle destinataire : le même que l'écran « À mettre à jour » et « Ma journée ». */
export const ROLE_RAPPEL = ROLE_MISE_A_JOUR;

/** Type des lignes du journal invest_rappels_matin / étiquette de la notification. */
export const TYPE_RAPPEL = "invest_rappel_matin";

const txt = (v) => (v == null ? "" : String(v).trim());

function jourValide(jour) {
  const j = String(jour || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(j) && Number.isFinite(Date.parse(`${j}T00:00:00Z`));
}

/** Jour ouvré = lundi à vendredi (les jours fériés ne sont pas exclus). */
export function estJourOuvre(jour) {
  if (!jourValide(jour)) return false;
  const d = new Date(`${String(jour).slice(0, 10)}T00:00:00Z`).getUTCDay();
  return d >= 1 && d <= 5;
}

/** Commerciaux destinataires : rôle « commercial » ET compte actif (actif === true). */
export function commerciauxDestinataires(utilisateurs) {
  const vus = new Set();
  const liste = [];
  for (const u of Array.isArray(utilisateurs) ? utilisateurs : []) {
    if (!u || txt(u.role).toLowerCase() !== ROLE_RAPPEL || u.actif !== true) continue;
    const cle = txt(u.id) || txt(u.email).toLowerCase();
    if (!cle || vus.has(cle)) continue;
    vus.add(cle);
    liste.push(u);
  }
  return liste.sort((a, b) => txt(a.nom).localeCompare(txt(b.nom), "fr"));
}

/** Prénom d'appel : premier mot du nom (« TOM FOURMOND » → « Tom »). */
export function prenomDe(nom) {
  const premier = txt(nom).split(/\s+/)[0] || "";
  if (!premier) return "";
  return premier === premier.toUpperCase()
    ? premier.charAt(0) + premier.slice(1).toLowerCase()
    : premier;
}

/**
 * Comptes du jour d'un commercial, par journeeConseiller (« Ma journée »).
 *   chargement : "ok" | "erreur" (lecture des prospects)
 * → { ok: true, actions, retards } ou { ok: false, raison } (jamais de 0 inventé).
 */
export function comptesDuJour({ prospects, jour, nom, chargement } = {}) {
  if (!jourValide(jour)) return { ok: false, raison: "jour illisible" };
  if (chargement !== "ok") return { ok: false, raison: "la liste des prospects n'a pas pu être lue" };
  if (!cleConseiller(nom)) return { ok: false, raison: "nom du commercial absent de son compte : impossible de retrouver ses prospects" };
  const j = journeeConseiller({ prospects, jour, nom, chargement: "ok" });
  if (j.etat === "impossible" || j.etat === "en_attente") return { ok: false, raison: j.raison || "comptes impossibles à établir" };
  const bloc = (id) => j.blocs.find((b) => b.id === id)?.lignes.length ?? 0;
  return { ok: true, actions: bloc("aujourdhui"), retards: bloc("retard") };
}

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/** « 5 actions prévues » / « 1 action prévue » / « aucune action prévue ». */
export function texteActions(n) {
  return n > 0 ? pluriel(n, "action prévue", "actions prévues") : "aucune action prévue";
}

/** « 12 prospects en retard » / « 1 prospect en retard » / « aucun prospect en retard ». */
export function texteRetards(n) {
  return n > 0 ? pluriel(n, "prospect en retard", "prospects en retard") : "aucun prospect en retard";
}

/**
 * Contenu du rappel (notification + e-mail). `lienSite` : adresse de
 * l'application (un commercial y arrive sur la Prospection, vue « Ma journée »).
 * Lien de la notification : « / » (ouvre l'application ; même arrivée).
 */
export function messageRappel({ nom, actions, retards, lienSite } = {}) {
  const prenom = prenomDe(nom);
  const bonjour = prenom ? `Bonjour ${prenom}` : "Bonjour";
  const resume = `${texteActions(actions)}, ${texteRetards(retards)}`;
  const phrase = `${bonjour} — aujourd'hui : ${resume}. Ouvre Ma journée pour les traiter.`;
  const site = txt(lienSite);
  return {
    titre: `Ma journée : ${pluriel(actions, "action", "actions")}, ${retards} en retard`,
    texte: `Aujourd'hui : ${resume}. Ouvre Ma journée pour les traiter.`,
    lien: "/",
    sujet: `[Profero Invest] Ta journée : ${pluriel(actions, "action", "actions")}, ${retards} en retard`,
    corps: [
      phrase,
      "",
      site ? `Ma journée (Prospection) : ${site}` : null,
      site ? "" : null,
      "Profero Invest",
    ].filter((l) => l !== null).join("\n"),
  };
}

/**
 * Plan du rappel d'un jour.
 *   jour               : « AAAA-MM-JJ », jour de Paris
 *   utilisateurs       : lignes utilisateurs { id, nom, email, role, actif }
 *   prospects          : invest_prospects non supprimés (mêmes lignes que la page)
 *   chargement         : "ok" | "erreur" (lecture des prospects)
 *   dejaTraites        : identifiants utilisateurs déjà présents au journal du jour
 *   lienSite           : adresse de l'application (e-mail)
 * → { jourOuvre, lignes: [{ utilisateur_id, nom, email, statut, actions, retards, raison, message }] }
 * statut : "a_envoyer" | "rien_a_signaler" (0 action et 0 retard : aucun envoi)
 *        | "impossible" (aucun envoi, raison) | "deja_traite" (journal du jour).
 */
export function planRappel({ jour, utilisateurs, prospects, chargement, dejaTraites = [], lienSite } = {}) {
  if (!estJourOuvre(jour)) return { jourOuvre: false, lignes: [] };
  const deja = new Set((dejaTraites || []).map((x) => txt(x)));
  const lignes = commerciauxDestinataires(utilisateurs).map((u) => {
    const base = { utilisateur_id: txt(u.id) || null, nom: txt(u.nom), email: txt(u.email).toLowerCase() || null };
    if (base.utilisateur_id && deja.has(base.utilisateur_id)) {
      return { ...base, statut: "deja_traite", actions: null, retards: null, raison: "rappel du jour déjà traité", message: null };
    }
    const c = comptesDuJour({ prospects, jour, nom: u.nom, chargement });
    if (!c.ok) return { ...base, statut: "impossible", actions: null, retards: null, raison: c.raison, message: null };
    if (c.actions === 0 && c.retards === 0) {
      return { ...base, statut: "rien_a_signaler", actions: 0, retards: 0, raison: null, message: null };
    }
    return {
      ...base, statut: "a_envoyer", actions: c.actions, retards: c.retards, raison: null,
      message: messageRappel({ nom: u.nom, actions: c.actions, retards: c.retards, lienSite }),
    };
  });
  return { jourOuvre: true, lignes };
}

/**
 * Statut final d'un rappel envoyé, d'après les deux canaux.
 *   push  : "envoye" | "aucun_appareil" | "sans_compte" | "serveur_non_configure" | "echec"
 *   email : "envoye" | "sans_adresse" | "non_configure" | "echec"
 * → { statut: "envoye" | "erreur", motif }
 */
export function statutFinal({ push, email } = {}) {
  if (push === "envoye" || email === "envoye") return { statut: "envoye", motif: null };
  return { statut: "erreur", motif: `aucun canal n'a abouti (notification : ${push || "?"} ; e-mail : ${email || "?"})` };
}
