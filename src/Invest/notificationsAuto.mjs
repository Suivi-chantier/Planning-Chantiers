// src/Invest/notificationsAuto.mjs — Notifications automatiques Invest
// (projet refonte-invest-audit, tâche 10).
//
// Module PUR : aucun accès base, aucune horloge (le jour et l'heure arrivent en
// paramètre). Il ne détecte RIEN lui-même : les retards, blocages et
// échéances viennent du classement existant du Tableau de bord / du mail du
// matin (`repartirEnColonnes` de tableauBord.mjs, rangé en niveaux par
// `niveauxUrgence` de dashboardPresentation.mjs). Il ne fait que :
//   - ranger ces dossiers en catégories de notification (En retard, Bloqué,
//     Aujourd'hui) pour UNE personne ;
//   - leur donner une clé d'état : on notifie un CHANGEMENT d'état, pas un état
//     qui dure (règle 2 du projet notifications-push) ;
//   - les fusionner avec les tâches confiées par un collègue (lignes de la
//     table invest_action_notifications) dans une seule liste classée ;
//   - reconnaître le destinataire par son identifiant utilisateur, avec un
//     rattrapage par le nom pour les anciennes lignes ;
//   - décider quoi envoyer sur le téléphone (heures de silence, regroupement,
//     jamais le rôle ouvrier).

import { niveauxUrgence } from "./dashboardPresentation.mjs";
import { estUtilisateurCourant } from "./annuaire.mjs";

const arr = (v) => (Array.isArray(v) ? v : []);
const jourDe = (v) => (v ? String(v).slice(0, 10) : "");
const norm = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Catégories, de la plus urgente à la moins urgente. L'ordre fait foi pour l'affichage. */
export const CATEGORIES = Object.freeze([
  { code: "retard", libelle: "En retard" },
  { code: "bloque", libelle: "Bloqué" },
  { code: "aujourdhui", libelle: "Aujourd'hui" },
  // Message d'un client dans son espace (projet portail-client-invest, tâche 13) : ligne écrite par la base.
  { code: "message", libelle: "Message d'un client" },
  { code: "confie", libelle: "Confié par un collègue" },
]);
const RANG = Object.fromEntries(CATEGORIES.map((c, i) => [c.code, i]));
export const libelleCategorie = (code) => CATEGORIES.find((c) => c.code === code)?.libelle || "Confié par un collègue";

/** Rôle qui ne reçoit jamais de notification sur téléphone (règle 1 de notifications-push). */
export const ROLE_SANS_PUSH = "ouvrier";

/** Heures de silence par défaut : 20 h à 7 h (décision de François, 03/12/2026). */
export const SILENCE_PAR_DEFAUT = Object.freeze({ debut: 20, fin: 7 });

// ── Détection : on range, on ne détecte pas ─────────────────────────────────

/** Un dossier est « bloqué » quand une de ses alertes rouges parle de blocage (même vocabulaire que estEnRetardOuBloque). */
export function estBloque(d) {
  return arr(d?.alerts).some((a) => a?.level === "danger" && /bloqu|blocked/.test(norm(`${a.code} ${a.label}`)));
}

function phraseDe(d) {
  const alerte = arr(d?.alerts).find((a) => a?.level === "danger") || arr(d?.alerts)[0];
  const alerteTexte = alerte?.label || d?.primaryAlert || "";
  const action = d?.next_action ? `Action : ${d.next_action}` : "";
  return [alerteTexte, action].filter(Boolean).join(" · ");
}

function entree(categorie, d) {
  const echeance = jourDe(d.due_date);
  return {
    categorie,
    // Clé d'état : change quand la catégorie ou l'échéance change ; reste la même
    // tant que l'état dure (un dossier en retard au même jour d'échéance ne
    // devient pas une nouvelle notification chaque matin).
    cle: `${categorie}|${d.key || `${d.type}_${d.id}`}|${echeance}`,
    dossierKey: d.key || `${d.type}_${d.id}`,
    type: d.type, id: d.id, sourceTable: d.sourceTable || null,
    clientId: d.raw?.client_id || d.client_id || null,
    titre: d.label || "Dossier",
    message: phraseDe(d),
    echeance,
    responsable: d.responsable || "",
  };
}

/**
 * Notifications automatiques d'UNE personne, à partir du classement du Tableau de bord.
 * @param {{ colonnes: {decision,watch,delegated,done}, jour: string, estMoi: (responsable:string)=>boolean }} p
 *   colonnes : sortie de repartirEnColonnes (dossiers déjà traités aujourd'hui exclus).
 *   estMoi   : fonction de test du responsable (même règle que « Mes dossiers »).
 * - En retard : dossiers « à décider » en retard (niveauxUrgence.retard) qui ne sont pas bloqués ;
 * - Bloqué : ceux de ce même niveau qui portent une alerte de blocage ;
 * - Aujourd'hui : dossiers prévus aujourd'hui (niveauxUrgence.aujourdhui) = ce que dit la tuile « Aujourd'hui ».
 * Un dossier n'apparaît que dans UNE catégorie.
 */
export function detecterAutomatiques({ colonnes, jour, estMoi }) {
  if (!colonnes || !jour || typeof estMoi !== "function") return [];
  const n = niveauxUrgence(colonnes, jour);
  const miens = (l) => arr(l).filter((d) => estMoi(d.responsable));
  return [
    ...miens(n.retard).map((d) => entree(estBloque(d) ? "bloque" : "retard", d)),
    ...miens(n.aujourdhui).map((d) => entree("aujourdhui", d)),
  ];
}

// ── Destinataire : par compte, avec rattrapage par le nom ───────────────────

/**
 * Cette ligne de notification est-elle pour cette personne ?
 * - la ligne porte un identifiant (`destinataire_id`) : il fait foi, le nom n'est pas consulté ;
 * - sinon (anciennes lignes, ou colonne absente) : rattrapage par le nom saisi, avec la même
 *   règle qu'avant (estUtilisateurCourant) — rien n'est réécrit.
 */
export function ligneEstPourMoi(ligne, profil) {
  const id = ligne?.destinataire_id;
  if (id !== undefined && id !== null && String(id) !== "") {
    return profil?.id !== undefined && profil?.id !== null && String(id) === String(profil.id);
  }
  return estUtilisateurCourant(ligne?.recipient, profil);
}

/**
 * Identifiant du compte pour un nom saisi à la main, ou null si on ne peut pas
 * trancher (aucun compte, ou plusieurs comptes qui répondent à ce prénom) :
 * dans ce cas la ligne garde le rattrapage par le nom, comme avant.
 */
export function identifiantPourNom(utilisateurs, nom) {
  if (!nom) return null;
  const trouves = arr(utilisateurs).filter((u) => u && u.actif !== false && estUtilisateurCourant(nom, u));
  const ids = [...new Set(trouves.map((u) => String(u.id)).filter((x) => x && x !== "undefined"))];
  return ids.length === 1 ? ids[0] : null;
}

// ── La boîte : une seule liste classée ──────────────────────────────────────

const estNonLueLigne = (n) => !n?.read_at && n?.status !== "read";

/**
 * Fusionne les automatiques (calculées à l'instant) et les lignes de la table.
 * @param {{ automatiques: object[], lignes: object[], lues: Set<string>|string[] }} p
 *   lues : clés d'état des automatiques déjà lues sur cet appareil.
 * Une ligne de la table qui porte la même clé d'état qu'une automatique la remplace
 * (le jour où le serveur écrira lui-même ces lignes, aucun doublon).
 * @returns {object[]} entrées { id, origine, categorie, titre, message, lue, quand, ... } classées :
 *   catégorie (urgence), puis non lues d'abord, puis la plus récente.
 */
export function composerBoite({ automatiques = [], lignes = [], lues = [] } = {}) {
  const luesSet = lues instanceof Set ? lues : new Set(arr(lues));
  const clesStockees = new Set(arr(lignes).map((l) => l?.cle_etat).filter(Boolean));
  const out = [];
  for (const a of arr(automatiques)) {
    if (clesStockees.has(a.cle)) continue;
    out.push({ ...a, id: `auto:${a.cle}`, origine: "auto", lue: luesSet.has(a.cle), quand: null });
  }
  for (const l of arr(lignes)) {
    const cat = RANG[l?.categorie] !== undefined ? l.categorie : "confie";
    out.push({
      id: l.id, origine: "ligne", ligne: l, categorie: cat,
      titre: l.title || "Action assignée", message: l.message || "",
      lue: !estNonLueLigne(l), quand: l.created_at || null, priorite: l.priority || null,
    });
  }
  return out.sort((x, y) =>
    (RANG[x.categorie] - RANG[y.categorie])
    || (Number(x.lue) - Number(y.lue))
    || String(y.quand || "").localeCompare(String(x.quand || "")));
}

/** Entrées rangées par catégorie (une catégorie vide n'est pas listée). */
export function grouperParCategorie(entrees) {
  return CATEGORIES
    .map((c) => ({ ...c, entrees: arr(entrees).filter((e) => e.categorie === c.code) }))
    .filter((g) => g.entrees.length > 0);
}

export const compterNonLues = (entrees) => arr(entrees).filter((e) => !e.lue).length;

/** Conserve les clés lues les plus récentes (un état disparu ne doit pas faire grossir la mémoire sans fin). */
export function clesALesGarder(lues, plafond = 400) {
  const liste = [...(lues instanceof Set ? lues : arr(lues))];
  return liste.slice(Math.max(0, liste.length - plafond));
}

// ── Téléphone : silence, regroupement, changement d'état ────────────────────

/** Vrai si l'heure (0 à 23, heure de Paris fournie par l'appelant) tombe dans la plage de silence. */
export function dansPlageSilence(heure, silence = SILENCE_PAR_DEFAUT) {
  const h = Number(heure);
  if (!Number.isInteger(h) || h < 0 || h > 23) return true; // heure inconnue : on se tait
  const d = Number.isInteger(silence?.debut) ? silence.debut : SILENCE_PAR_DEFAUT.debut;
  const f = Number.isInteger(silence?.fin) ? silence.fin : SILENCE_PAR_DEFAUT.fin;
  if (d === f) return false;
  return d > f ? (h >= d || h < f) : (h >= d && h < f);
}

const PLURIEL = {
  retard: ["action en retard", "actions en retard"],
  bloque: ["dossier bloqué", "dossiers bloqués"],
  aujourdhui: ["échéance aujourd'hui", "échéances aujourd'hui"],
};

/**
 * Ce qui part sur le téléphone d'UNE personne, à cet instant.
 * @param {{ automatiques: object[], dejaNotifiees: Set<string>|string[], heure: number, role: string,
 *           actif?: boolean, silence?: {debut:number,fin:number} }} p
 *   actif : interrupteur « recevoir aussi sur mon téléphone » de la personne (faux = rien).
 * @returns {{ envoyer: boolean, motif: string, pushs: object[], aMarquerNotifiees: string[] }}
 * - rôle ouvrier : jamais ;
 * - changement d'état seulement : une clé déjà notifiée ne repart pas ;
 * - dans le silence (20 h à 7 h) : rien ne part, rien n'est marqué notifié (la détection reste
 *   disponible au prochain créneau : report, pas perte) ;
 * - regroupement : un seul message par catégorie (« 3 actions en retard »), pas un par dossier.
 */
export function selectionPourTelephone({ automatiques = [], dejaNotifiees = [], heure, role, actif = true, silence = SILENCE_PAR_DEFAUT } = {}) {
  const vide = (motif) => ({ envoyer: false, motif, pushs: [], aMarquerNotifiees: [] });
  if (String(role || "").trim().toLowerCase() === ROLE_SANS_PUSH) return vide("role_ouvrier");
  if (!String(role || "").trim()) return vide("role_inconnu");
  if (actif === false) return vide("interrupteur_coupe");
  const deja = dejaNotifiees instanceof Set ? dejaNotifiees : new Set(arr(dejaNotifiees));
  const nouvelles = arr(automatiques).filter((a) => !deja.has(a.cle));
  if (nouvelles.length === 0) return vide("rien_de_nouveau");
  if (dansPlageSilence(heure, silence)) return vide("plage_de_silence");
  const pushs = [];
  for (const code of ["retard", "bloque", "aujourdhui"]) {
    const l = nouvelles.filter((a) => a.categorie === code);
    if (!l.length) continue;
    const [un, plusieurs] = PLURIEL[code];
    pushs.push({
      categorie: code,
      titre: `${l.length} ${l.length === 1 ? un : plusieurs}`,
      texte: l.slice(0, 3).map((a) => a.titre).join(", ") + (l.length > 3 ? ` et ${l.length - 3} autre${l.length - 3 > 1 ? "s" : ""}` : ""),
      cles: l.map((a) => a.cle),
    });
  }
  return { envoyer: pushs.length > 0, motif: "ok", pushs, aMarquerNotifiees: pushs.flatMap((p) => p.cles) };
}
