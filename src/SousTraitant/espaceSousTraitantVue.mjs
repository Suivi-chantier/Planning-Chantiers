// ─────────────────────────────────────────────────────────────────────────────
// espaceSousTraitantVue — logique PURE de l'espace sous-traitant
// (/espace-sous-traitant ; projet « Chantiers sous-traités », tâche 12 ;
// docs/projets/chantiers-sous-traites.md, « Accès sous-traitant », étape 9).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// réponses des fonctions de la base (sous_traitant_*) arrivent en paramètre.
// Façade front : espaceSousTraitantVue.js.
//
// 1. ROUTAGE. Un sous-traitant se connecte avec un jeton étiqueté
//    « client_invest », comme les clients du portail. Ce qui le distingue :
//    sous_traitant_moi() lui répond (un client reçoit l'erreur 42501). Un
//    collaborateur (autre étiquette) n'est jamais concerné : la question n'est
//    même pas posée. Si la réponse est impossible (réseau), on ne devine pas :
//    « indéterminé », et aucun écran collaborateur ne s'ouvre.
//
// 2. AFFICHAGE. L'écran ne montre QUE ce que ces fonctions retiennent ici, champ
//    par champ (liste blanche) : un champ ajouté plus tard par la base
//    n'apparaît jamais tout seul. Aucun chiffre Profero : seuls le montant de
//    SON contrat, les quantités des ouvrages et les % d'avancement.
//
// 3. Une impossibilité reste visible : avancement « à confirmer » quand la
//    base ne le connaît pas, ouvrages « en cours de vérification », consignes
//    « pas encore disponibles » (différent de « aucune consigne »), erreur de
//    chargement jamais présentée comme « aucun chantier ».
// ─────────────────────────────────────────────────────────────────────────────

import { POPULATION_CLIENT } from "../Portail/portailVue.mjs";

export const CHEMIN_ESPACE_SOUS_TRAITANT = "/espace-sous-traitant";
export const CHEMIN_ESPACE_CLIENT = "/espace-client";
/** Destination quand on ne sait pas trancher (réseau) : ni bureau, ni espace. */
export const DESTINATION_INDETERMINEE = "indetermine";
/** Code PostgreSQL renvoyé par les fonctions sous_traitant_* à qui n'est pas un sous-traitant actif. */
export const CODE_PAS_SOUS_TRAITANT = "42501";

const txt = (v) => (v == null ? "" : String(v));
const texte = (v) => { const s = txt(v).trim(); return s || null; };

// ─── 1. Routage ─────────────────────────────────────────────────────────────

/**
 * Quelle application charger pour cette adresse (utilisé par main.jsx).
 * @returns "portail" | "sous-traitant" | "publique" | "bureau"
 */
export function routeDeLaPage(pathname) {
  const p = txt(pathname);
  if (/^\/espace-client(\/|$)/.test(p)) return "portail";
  if (/^\/espace-sous-traitant(\/|$)/.test(p)) return "sous-traitant";
  if (/^\/o\/[^/]+\/?$/.test(p)) return "publique";
  return "bureau";
}

/**
 * Réponse de sous_traitant_moi() → { statut: "oui", moi } | { statut: "non" } | { statut: "erreur" }.
 * « non » SEULEMENT sur le refus explicite de la base (42501) : toute autre
 * erreur (réseau, base indisponible) reste « erreur », jamais « client ».
 */
export function lectureSousTraitantMoi(reponse) {
  if (!reponse || typeof reponse !== "object") return { statut: "erreur" };
  const { data, error } = reponse;
  if (error) return txt(error.code) === CODE_PAS_SOUS_TRAITANT ? { statut: "non" } : { statut: "erreur" };
  if (!data || typeof data !== "object") return { statut: "erreur" };
  return { statut: "oui", moi: { nom: texte(data.nom), entreprise: texte(data.entreprise) } };
}

/** Faut-il demander à la base si ce compte est un sous-traitant ? Seulement pour un jeton « client_invest ». */
export const estCompteExterne = (population) => population === POPULATION_CLIENT;

/**
 * Où envoyer un compte après connexion.
 * @param population  étiquette du jeton (populationDuJeton)
 * @param lecture     lectureSousTraitantMoi(...) — ignorée pour un collaborateur
 * @returns null (bureau, inchangé) | CHEMIN_ESPACE_SOUS_TRAITANT | CHEMIN_ESPACE_CLIENT | DESTINATION_INDETERMINEE
 */
export function destinationCompte(population, lecture) {
  if (!estCompteExterne(population)) return null;
  if (lecture?.statut === "oui") return CHEMIN_ESPACE_SOUS_TRAITANT;
  if (lecture?.statut === "non") return CHEMIN_ESPACE_CLIENT;
  return DESTINATION_INDETERMINEE;
}

/**
 * Lien reçu par e-mail : ?token_hash=…&type=magiclink|email|invite|recovery.
 * invite / recovery → le sous-traitant choisit son mot de passe ; magiclink /
 * email → il entre directement. null sinon.
 */
export function lireLienConnexion(search) {
  try {
    const p = new URLSearchParams(search || "");
    const tokenHash = p.get("token_hash");
    const type = p.get("type");
    if (!tokenHash || !["magiclink", "email", "invite", "recovery"].includes(type)) return null;
    return { tokenHash, type, choisirMotDePasse: type === "invite" || type === "recovery" };
  } catch { return null; }
}

/** Saisie de connexion : e-mail tel quel, identifiant sans « @ » → e-mail technique (même règle que le bureau). */
export function emailDeConnexion(saisie, versEmailIdentifiant) {
  const s = txt(saisie).trim().toLowerCase();
  if (!s) return "";
  return s.includes("@") ? s : versEmailIdentifiant(s);
}

// ─── 2. Mise en forme ───────────────────────────────────────────────────────

/** "2027-01-04" → "04/01/2027" ; illisible → "". */
export function dateCourte(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(txt(iso));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** Période d'intervention lisible ; aucune date → message explicite (jamais vide). */
export function periodeIntervention(debut, fin) {
  const d = dateCourte(debut), f = dateCourte(fin);
  if (d && f) return d === f ? `Le ${d}` : `Du ${d} au ${f}`;
  if (d) return `À partir du ${d}`;
  if (f) return `Jusqu'au ${f}`;
  return "Dates d'intervention pas encore communiquées";
}

const nombreFr = (n, decimales) => {
  const fixe = Math.abs(n).toFixed(decimales);
  const [ent, dec] = fixe.split(".");
  const groupes = ent.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${n < 0 ? "-" : ""}${groupes}${dec ? `,${dec}` : ""}`;
};

/** Montant de SON contrat ; non renseigné → message (jamais « 0 € »). */
export function montantContrat(v) {
  const n = typeof v === "number" ? v : (v == null || v === "" ? NaN : Number(v));
  if (!Number.isFinite(n)) return { connu: false, texte: "Montant de votre contrat pas encore renseigné" };
  return { connu: true, texte: `${nombreFr(n, 2)} € HT` };
}

/** Quantité d'un ouvrage : « 12,5 m² » ; sans quantité → null (rien d'affiché). */
export function quantiteOuvrage(quantite, unite) {
  if (typeof quantite !== "number" || !Number.isFinite(quantite)) return null;
  const dec = Number.isInteger(quantite) ? 0 : Math.min(3, (String(quantite).split(".")[1] || "").length);
  const u = texte(unite);
  return `${nombreFr(quantite, dec)}${u ? ` ${u}` : ""}`;
}

const STATUTS = Object.freeze({ a_l_etude: "À l'étude", planifie: "Planifié", en_cours: "En cours", termine: "Terminé" });
/** Statut du chantier en clair ; inconnu → lisible (jamais une clé technique) ; absent → null. */
export function libelleStatut(statut) {
  const s = texte(statut);
  if (!s) return null;
  return STATUTS[s] ?? s.replace(/_/g, " ");
}

// ─── 3. Ce que l'écran affiche (listes blanches) ────────────────────────────

/** Champs d'une carte de la liste des chantiers. */
export function carteChantier(c) {
  const o = c && typeof c === "object" ? c : {};
  return {
    id: txt(o.id),
    nom: texte(o.nom) || "Chantier",
    operation: texte(o.operation),
    adresse: texte(o.adresse),
    statut: libelleStatut(o.statut),
    periode: periodeIntervention(o.intervention_debut, o.intervention_fin),
    archive: o.archive === true,
  };
}

/**
 * Réponse de sous_traitant_mes_chantiers() → état de la liste.
 * { etat: "erreur" } | { etat: "vide" } | { etat: "ok", enCours: [...], archives: [...] }
 * Chantiers en cours d'abord, archivés à part (marqués), ordre de la base gardé.
 */
export function listeChantiers(reponse) {
  if (!reponse || reponse.error || !Array.isArray(reponse.data)) return { etat: "erreur" };
  const cartes = reponse.data.filter((c) => c && typeof c === "object" && c.id != null).map(carteChantier);
  if (!cartes.length) return { etat: "vide" };
  return { etat: "ok", enCours: cartes.filter((c) => c.archive !== true), archives: cartes.filter((c) => c.archive === true) };
}

/** Message quand les ouvrages ne peuvent pas être montrés ; null si tout va bien. */
export function messageOuvrages(etat) {
  if (etat === "ok") return null;
  if (etat === "aucun_ouvrage") return "Profero n'a pas encore détaillé les ouvrages de ce chantier. Ils apparaîtront ici dès qu'ils seront prêts.";
  if (etat === "a_verifier_par_profero") return "Les ouvrages de ce chantier sont en cours de vérification par Profero. La saisie de l'avancement sera possible dès que ce sera fait.";
  return "Les ouvrages de ce chantier ne peuvent pas être affichés pour le moment. Contactez votre conducteur de travaux Profero.";
}

/** Consignes : clé absente (base pas encore à jour) ≠ aucune consigne. */
export function consignesChantier(c) {
  if (!c || typeof c !== "object" || !Object.prototype.hasOwnProperty.call(c, "consignes")) {
    return { etat: "indisponible", texte: "Les consignes de Profero apparaîtront ici prochainement." };
  }
  const t = texte(c.consignes);
  return t ? { etat: "ok", texte: t } : { etat: "vide", texte: "Aucune consigne particulière pour ce chantier." };
}

/** Un ouvrage tel qu'affiché : libellé, quantité, avancement (jamais de prix). */
export function ouvrageAffiche(o) {
  const x = o && typeof o === "object" ? o : {};
  const connu = x.avancement_connu === true && typeof x.avancement === "number" && Number.isFinite(x.avancement);
  return {
    id: txt(x.id),
    libelle: texte(x.libelle) || "Ouvrage sans libellé",
    quantite: quantiteOuvrage(x.quantite, x.unite),
    avancement: connu ? Math.max(0, Math.min(100, Math.round(x.avancement))) : null,
    aConfirmer: !connu,
  };
}

/**
 * Réponse de sous_traitant_chantier(id) → fiche affichée.
 * { etat: "erreur" } | { etat: "introuvable" } | { etat: "ok", fiche }
 */
export function ficheChantier(reponse) {
  if (!reponse || reponse.error) return { etat: "erreur" };
  const c = reponse.data;
  if (c == null) return { etat: "introuvable" };
  if (typeof c !== "object") return { etat: "erreur" };
  const etatOuvrages = txt(c.ouvrages_etat);
  const ouvragesOk = etatOuvrages === "ok" && Array.isArray(c.ouvrages);
  return {
    etat: "ok",
    fiche: {
      ...carteChantier(c),
      montant: montantContrat(c.montant_contrat_ht),
      consignes: consignesChantier(c),
      plans: (Array.isArray(c.plans) ? c.plans : []).filter((p) => p && p.id != null)
        .map((p) => ({ id: txt(p.id), nom: texte(p.nom) || "Plan", maj: dateCourte(p.maj) })),
      ouvrages: {
        etat: ouvragesOk ? "ok" : (etatOuvrages || "inconnu"),
        message: ouvragesOk ? null : messageOuvrages(etatOuvrages || "inconnu"),
        liste: ouvragesOk ? c.ouvrages.filter((o) => o && typeof o === "object").map(ouvrageAffiche) : [],
      },
      // Un chantier archivé reste consultable ; la saisie y est fermée (chantier terminé côté Profero).
      saisieOuverte: ouvragesOk && c.archive !== true,
    },
  };
}

// ─── 4. Saisie de l'avancement ──────────────────────────────────────────────

/** Même règle que normaliserPourcentageSaisi (avancementSousTraite.mjs) : entier 0-100, illisible → null. */
export function normaliserPourcentage(valeur) {
  if (valeur == null || valeur === "") return null;
  const n = typeof valeur === "number" ? valeur : Number(String(valeur).replace(",", ".").replace(/[\s%]/g, ""));
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

const MESSAGES_SAISIE = Object.freeze({
  enregistre: ["ok", "Avancement enregistré. Profero le voit tout de suite."],
  inchange: ["ok", "Cet avancement était déjà enregistré."],
  pourcentage_invalide: ["erreur", "Ce pourcentage n'est pas lisible : choisissez une valeur entre 0 et 100."],
  chantier_introuvable: ["erreur", "Ce chantier ne vous est plus confié. Rechargez la page ou contactez Profero."],
  phasage_introuvable: ["erreur", "Les ouvrages de ce chantier ne sont pas encore prêts côté Profero. Réessayez plus tard."],
  phasage_ambigu: ["erreur", "Les ouvrages de ce chantier sont en cours de vérification par Profero. Votre saisie n'a pas été enregistrée."],
  ouvrage_introuvable: ["erreur", "Cet ouvrage a été modifié ou retiré par Profero. Rechargez la page."],
  ouvrage_ambigu: ["erreur", "Cet ouvrage est en double côté Profero. Votre saisie n'a pas été enregistrée : prévenez votre conducteur de travaux."],
});

/**
 * Réponse de sous_traitant_saisir_avancement → retour à l'écran.
 * @returns { ok: boolean, ton: "ok" | "erreur", message, avancement: number|null }
 */
export function resultatSaisie(reponse) {
  if (!reponse || typeof reponse !== "object") {
    return { ok: false, ton: "erreur", message: "La saisie n'a pas pu être envoyée. Vérifiez votre connexion et réessayez.", avancement: null };
  }
  if (reponse.error) {
    const refus = txt(reponse.error.code) === CODE_PAS_SOUS_TRAITANT;
    return {
      ok: false, ton: "erreur", avancement: null,
      message: refus ? "Votre accès n'est plus ouvert. Contactez Profero."
        : "La saisie n'a pas pu être envoyée. Vérifiez votre connexion et réessayez.",
    };
  }
  const d = reponse.data && typeof reponse.data === "object" ? reponse.data : {};
  const code = txt(d.code);
  const connu = MESSAGES_SAISIE[code];
  const avancement = typeof d.avancement === "number" ? d.avancement : null;
  if (d.ok === true && connu && connu[0] === "ok") return { ok: true, ton: "ok", message: connu[1], avancement };
  if (d.ok === true) return { ok: true, ton: "ok", message: "Avancement enregistré.", avancement };
  if (connu) return { ok: false, ton: "erreur", message: connu[1], avancement: null };
  return { ok: false, ton: "erreur", message: `La saisie n'a pas été enregistrée (${code ? code.replace(/_/g, " ") : "raison inconnue"}). Contactez Profero.`, avancement: null };
}

// ─── 5. Contrôle : aucun chiffre Profero ────────────────────────────────────

/**
 * Clés qui ne doivent JAMAIS figurer dans ce que l'écran affiche (prix, marges,
 * coûts, devis, facturation, heures, taux). Sert au contrôle
 * verif-espace-sous-traitant.
 */
export const CLES_INTERDITES = Object.freeze([
  /prix/i, /marge/i, /co[uû]t/i, /devis/i, /factur/i, /vendu/i, /taux/i, /heure/i, /(^|_)ratio/i,
  /total/i, /budget/i, /production/i, /\bht\b/i, /_ht$/i, /tva/i, /remise/i, /benefice|bénéfice/i,
]);

/** Liste des chemins de clés interdites trouvés dans un objet affiché (vide si conforme). */
export function clesInterditesTrouvees(valeur, chemin = "") {
  if (Array.isArray(valeur)) return valeur.flatMap((v, i) => clesInterditesTrouvees(v, `${chemin}[${i}]`));
  if (!valeur || typeof valeur !== "object") return [];
  return Object.entries(valeur).flatMap(([k, v]) => [
    ...(CLES_INTERDITES.some((re) => re.test(k)) ? [`${chemin}.${k}`] : []),
    ...clesInterditesTrouvees(v, `${chemin}.${k}`),
  ]);
}
