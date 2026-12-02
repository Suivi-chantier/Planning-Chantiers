// supabase/functions/qonto-connexion/qontoConnexion.mjs
//
// Règles PURES de la connexion Qonto (projet « Banque connectée et toutes les
// factures », tâche 1). Aucun accès Supabase, aucun réseau, aucune horloge,
// aucun effet de bord : index.ts fournit les réponses de Qonto et l'heure,
// ce module tranche et met en forme.
// Importé tel quel par Deno (index.ts), par le navigateur via la façade
// qontoConnexion.js (écran Réglages › Maintenance) et par Node
// (scripts/verif-qonto-connexion.mjs).
//
// Invariant « une impossibilité doit rester visible » : un compte dont les
// mouvements n'ont pas pu être lus porte `mouvements: null` et l'erreur exacte
// renvoyée par Qonto — jamais 0. Un compte externe (Crédit Agricole…) pour
// lequel Qonto renvoie 0 mouvement est signalé « à vérifier » : l'API ne
// garantit pas que les mouvements d'un compte externe sont transmis.

export const ACTIONS = Object.freeze(["etat", "enregistrer", "tester"]);

export const QONTO_API = "https://thirdparty.qonto.com/v2";
export const JOURS_FENETRE = 30;
export const PAR_PAGE = 100;
// Garde-fou : 50 pages × 100 = 5 000 mouvements sur 30 jours et par compte.
// Au-delà, le décompte est marqué « tronqué » (jamais présenté comme complet).
export const PAGES_MAX = 50;

// Code banque Qonto dans un IBAN français (caractères 5 à 9) : 16958.
const CODE_BANQUE_QONTO = "16958";

const LOGIN_MAX = 100;
const CLE_MIN = 8;
const CLE_MAX = 200;

// ── Demande ─────────────────────────────────────────────────────────────────

/**
 * Valide le corps de la demande envoyée par l'écran.
 * @returns {{ ok: true, action: string, login?: string, cle?: string }
 *         | { ok: false, statut: 400, erreur: string }}
 */
export function validerDemande(corps) {
  const action = String(corps?.action || "");
  if (!ACTIONS.includes(action)) return { ok: false, statut: 400, erreur: "Action inconnue." };
  if (action !== "enregistrer") return { ok: true, action };

  const login = String(corps?.login ?? "").trim();
  const cle = String(corps?.cle ?? "").trim();
  if (!login) return { ok: false, statut: 400, erreur: "L'identifiant est vide." };
  if (login.length > LOGIN_MAX) return { ok: false, statut: 400, erreur: "L'identifiant est trop long." };
  if (/[\s:]/.test(login)) {
    return { ok: false, statut: 400, erreur: "L'identifiant ne doit contenir ni espace ni « : »." };
  }
  if (!cle) return { ok: false, statut: 400, erreur: "La clé secrète est vide." };
  if (cle.length < CLE_MIN || cle.length > CLE_MAX) {
    return { ok: false, statut: 400, erreur: "La clé secrète n'a pas une longueur normale : vérifiez le copier-coller." };
  }
  if (/\s/.test(cle)) return { ok: false, statut: 400, erreur: "La clé secrète ne doit pas contenir d'espace." };
  return { ok: true, action, login, cle };
}

// ── Clé : jamais renvoyée ───────────────────────────────────────────────────

/** Les 4 derniers caractères de la clé (seule partie jamais montrée). */
export function finCle(cle) {
  const s = String(cle || "");
  return s.length >= CLE_MIN ? s.slice(-4) : "";
}

/** « •••• abcd » : affichage de la clé enregistrée. */
export function cleMasquee(fin) {
  return fin ? `•••• ${fin}` : "••••";
}

/**
 * État renvoyé au navigateur à partir de la ligne enregistrée.
 * Ne contient JAMAIS la clé : seulement ses 4 derniers caractères.
 */
export function etatPublic(ligne) {
  if (!ligne || !ligne.login || !ligne.cle_secrete) {
    return { connecte: false, login: null, cle_fin: null, enregistre_le: null, enregistre_par: null };
  }
  return {
    connecte: true,
    login: String(ligne.login),
    cle_fin: finCle(ligne.cle_secrete),
    enregistre_le: ligne.enregistre_le || null,
    enregistre_par: ligne.enregistre_par || null,
  };
}

/** En-tête Authorization de l'API Business Qonto : « login:clé ». */
export function enteteAuthorization(login, cle) {
  return `${login}:${cle}`;
}

/**
 * Nettoie un message venu de Qonto avant de le renvoyer : texte court, sans la
 * clé ni rien qui y ressemble (longue suite de caractères).
 */
export function nettoyerMessage(brut, secrets = []) {
  let s = typeof brut === "string" ? brut : brut == null ? "" : JSON.stringify(brut);
  for (const sec of secrets) {
    if (sec && String(sec).length >= 4) s = s.split(String(sec)).join("[masqué]");
  }
  s = s.replace(/[A-Za-z0-9_\-.]{24,}/g, "[masqué]").replace(/\s+/g, " ").trim();
  return s.slice(0, 300);
}

/** Extrait le détail lisible d'un corps d'erreur Qonto (formats variés). */
export function detailErreurQonto(corps) {
  if (!corps || typeof corps !== "object") return typeof corps === "string" ? corps : "";
  if (typeof corps.message === "string") return corps.message;
  if (Array.isArray(corps.errors)) {
    return corps.errors
      .map((e) => (typeof e === "string" ? e : [e?.code, e?.detail || e?.message].filter(Boolean).join(" : ")))
      .filter(Boolean)
      .join(" ; ");
  }
  if (typeof corps.error === "string") return corps.error;
  if (typeof corps.errors === "object" && corps.errors) return JSON.stringify(corps.errors);
  return "";
}

/** Message lisible selon le code HTTP renvoyé par Qonto. */
export function messageErreurQonto(statut, detail = "") {
  const suffixe = detail ? ` Réponse de Qonto : « ${detail} »` : "";
  if (statut === 0) return "Qonto n'a pas répondu (délai dépassé ou réseau)." + suffixe;
  if (statut === 401) return "Qonto refuse l'identifiant ou la clé (401) : vérifiez le copier-coller, ou la clé a été révoquée." + suffixe;
  if (statut === 403) return "Qonto refuse l'accès à cette information (403)." + suffixe;
  if (statut === 404) return "Qonto ne trouve pas cette ressource (404)." + suffixe;
  if (statut === 400 || statut === 422) return `Qonto refuse la demande (${statut}).` + suffixe;
  if (statut === 429) return "Qonto limite le nombre d'appels (429) : réessayez dans quelques minutes." + suffixe;
  if (statut >= 500) return `Qonto est indisponible (${statut}) : réessayez plus tard.` + suffixe;
  return `Réponse inattendue de Qonto (${statut}).` + suffixe;
}

// ── Fenêtre et pagination ───────────────────────────────────────────────────

/** Début de la fenêtre de test (ISO), à partir de l'heure fournie. */
export function debutFenetre(maintenantIso, jours = JOURS_FENETRE) {
  const t = Date.parse(maintenantIso);
  if (!Number.isFinite(t)) throw new Error("Date de référence invalide.");
  return new Date(t - jours * 86_400_000).toISOString();
}

/** Chemin de la requête des mouvements d'un compte. */
export function cheminTransactions({ compteId, iban, depuis, page }) {
  const p = new URLSearchParams();
  if (compteId) p.set("bank_account_id", compteId);
  else if (iban) p.set("iban", iban);
  p.set("settled_at_from", depuis);
  p.set("per_page", String(PAR_PAGE));
  p.set("current_page", String(page));
  return `/transactions?${p.toString()}`;
}

/** Page suivante d'après le champ `meta` de Qonto, ou null s'il n'y en a pas. */
export function pageSuivante(meta, pageCourante) {
  if (!meta || typeof meta !== "object") return null;
  const n = Number(meta.next_page);
  if (meta.next_page != null && Number.isInteger(n) && n > pageCourante) return n;
  const total = Number(meta.total_pages);
  if (meta.next_page === undefined && Number.isInteger(total) && pageCourante < total) return pageCourante + 1;
  return null;
}

// ── Comptes ─────────────────────────────────────────────────────────────────

/** IBAN masqué : « FR76 •••• 1234 ». */
export function masquerIban(iban) {
  const s = String(iban || "").replace(/\s+/g, "").toUpperCase();
  if (s.length < 8) return s ? "••••" : "";
  return `${s.slice(0, 4)} •••• ${s.slice(-4)}`;
}

/**
 * Qonto ou externe. Le champ `is_external_account` est utilisé s'il est
 * présent ; sinon on regarde le code banque de l'IBAN (16958 = Qonto).
 * @returns {"qonto"|"externe"|"inconnu"}
 */
export function typeCompte(compte) {
  if (compte?.is_external_account === true || compte?.external === true) return "externe";
  if (compte?.is_external_account === false) return "qonto";
  const iban = String(compte?.iban || "").replace(/\s+/g, "").toUpperCase();
  if (iban.startsWith("FR") && iban.length >= 9) {
    return iban.slice(4, 9) === CODE_BANQUE_QONTO ? "qonto" : "externe";
  }
  return "inconnu";
}

export function libelleType(type) {
  if (type === "qonto") return "Qonto";
  if (type === "externe") return "Banque externe (reliée à Qonto)";
  return "Banque non identifiée";
}

function solde(compte) {
  if (typeof compte?.balance === "number") return compte.balance;
  if (typeof compte?.balance_cents === "number") return compte.balance_cents / 100;
  if (typeof compte?.balance === "string" && compte.balance.trim() !== "" && Number.isFinite(Number(compte.balance))) {
    return Number(compte.balance);
  }
  return null;
}

/**
 * Liste des comptes à partir de la réponse de GET /organization.
 * Défensif : la liste peut être dans organization.bank_accounts, et des
 * comptes externes peuvent arriver dans une liste séparée.
 */
export function extraireComptes(reponse) {
  const org = reponse?.organization ?? reponse ?? {};
  const listes = [org.bank_accounts, org.external_bank_accounts, org.external_accounts].filter(Array.isArray);
  const vus = new Set();
  const comptes = [];
  for (const liste of listes) {
    for (const c of liste) {
      if (!c || typeof c !== "object") continue;
      const cle = c.id || c.slug || c.iban;
      if (cle && vus.has(cle)) continue;
      if (cle) vus.add(cle);
      const type = typeCompte(c);
      comptes.push({
        id: c.id ? String(c.id) : null,
        iban: c.iban ? String(c.iban) : null,
        nom: String(c.name || c.slug || "Compte sans nom"),
        type,
        banque: libelleType(type),
        iban_masque: masquerIban(c.iban),
        solde: solde(c),
        devise: c.currency ? String(c.currency) : null,
        statut: c.status ? String(c.status) : null,
      });
    }
  }
  return comptes;
}

/** Nom de l'organisation (raison sociale). */
export function nomOrganisation(reponse) {
  const org = reponse?.organization ?? reponse ?? {};
  return String(org.legal_name || org.name || org.slug || "") || null;
}

/**
 * Résultat d'un compte pour l'écran. `lecture` vient de index.ts :
 *   { ok: true, nombre, total?, tronque? }  ou  { ok: false, statut, message }
 * Jamais d'IBAN complet ni d'identifiant interne en sortie.
 */
export function resultatCompte(compte, lecture) {
  const base = {
    nom: compte.nom,
    type: compte.type,
    banque: compte.banque,
    iban_masque: compte.iban_masque,
    solde: compte.solde,
    devise: compte.devise,
    statut: compte.statut,
  };
  if (!lecture || lecture.ok !== true) {
    return {
      ...base,
      lisible: false,
      mouvements: null,
      tronque: false,
      a_verifier: false,
      erreur: lecture?.message || "Mouvements non lus (raison inconnue).",
      qonto_status: lecture?.statut ?? null,
    };
  }
  const nombre = Number(lecture.nombre) || 0;
  // Si Qonto annonce un total différent du décompte, on garde le décompte et on
  // le signale : un écart ne doit pas passer inaperçu.
  const total = Number.isInteger(lecture.total) ? lecture.total : null;
  return {
    ...base,
    lisible: true,
    mouvements: nombre,
    total_annonce: total,
    tronque: lecture.tronque === true,
    // Compte externe à 0 : impossible de distinguer « aucun mouvement » de
    // « mouvements non transmis par l'API ». On le dit.
    a_verifier: compte.type !== "qonto" && nombre === 0,
    erreur: null,
    qonto_status: null,
  };
}

/** Phrase courte qui résume la colonne « Mouvements » d'un compte. */
export function texteMouvements(r) {
  if (!r || r.lisible !== true || r.mouvements == null) {
    return `Illisible : ${r?.erreur || "raison inconnue"}`;
  }
  const n = r.mouvements;
  let s = `${n} mouvement${n > 1 ? "s" : ""}`;
  if (r.tronque) s += ` (au moins : lecture arrêtée à ${PAGES_MAX * PAR_PAGE})`;
  if (r.total_annonce != null && r.total_annonce !== n && !r.tronque) s += ` (Qonto en annonce ${r.total_annonce})`;
  if (r.a_verifier) s += " — à vérifier : 0 sur un compte externe peut vouloir dire que Qonto ne transmet pas ses mouvements";
  return s;
}

/** Résumé global du test. */
export function resumeTest(comptes) {
  const liste = Array.isArray(comptes) ? comptes : [];
  const illisibles = liste.filter((c) => c.lisible !== true).length;
  const aVerifier = liste.filter((c) => c.a_verifier).length;
  const mouvements = liste.reduce((s, c) => s + (c.lisible === true ? c.mouvements : 0), 0);
  const morceaux = [`${liste.length} compte${liste.length > 1 ? "s" : ""} trouvé${liste.length > 1 ? "s" : ""}`];
  morceaux.push(`${mouvements} mouvement${mouvements > 1 ? "s" : ""} lu${mouvements > 1 ? "s" : ""} sur les comptes lisibles`);
  if (illisibles) morceaux.push(`${illisibles} compte${illisibles > 1 ? "s" : ""} illisible${illisibles > 1 ? "s" : ""}`);
  if (aVerifier) morceaux.push(`${aVerifier} à vérifier`);
  return { nb_comptes: liste.length, illisibles, a_verifier: aVerifier, mouvements, texte: morceaux.join(" · ") };
}
