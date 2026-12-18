// src/Invest/crm/pretPortail.mjs — liste de contrôle « Prêt pour le portail » d'un client Invest
// (projet lancement-portail-client, tâche 1). Vue BUREAU seulement : jamais affichée au client.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les lignes de la base et la
// date du jour (« AAAA-MM-JJ ») arrivent en paramètre. Façade front : ./pretPortail.js.
//
// Règle du projet : un client n'est invité dans son espace que si sa fiche est « prête ». Pour chaque
// client, huit points disent ce que le client verrait le jour de son invitation et, quand un point
// n'est pas rempli, CE QUI MANQUE et QUI doit agir.
//
//   1. email       — adresse e-mail lisible sur la fiche client (l'invitation part à cette adresse) ;
//   2. etape       — une étape en cours (en cours, en attente ou bloquée) dans le dossier en cours ;
//   3. action      — sur cette étape : une prochaine action écrite ET une échéance non dépassée ;
//   4. criteres    — budget + zone recherchée + au moins un critère sur le type d'investissement
//                    (stratégie, travaux acceptés ou rendement visé) ;
//   5. biens       — au moins un bien montré au client (montré ou écarté avec sa raison) ;
//   6. pieces      — les pièces obligatoires pour CE client (mêmes règles que l'étude patrimoniale :
//                    obligatoire, pertinente, pas « Non applicable ») sont demandées, reçues ou validées ;
//   7. conseiller  — conseiller du dossier actif, carte complète (photo, téléphone, WhatsApp, lien de
//                    rendez-vous Google Agenda) ;
//   8. visible     — dossier montré au client (case « Montrer au client » de la mission) : sans elle,
//                    le client ne voit ni ses étapes ni son avancement.
//
// Une impossibilité reste visible. Chaque point a un état :
//   ok          — rempli ;
//   manque      — pas rempli : le client verrait une information fausse, en retard ou vide ;
//   a_confirmer — rien d'enregistré, et c'est peut-être juste (ex. aucun bien étudié pendant la
//                 recherche) : ni « prêt » ni « vide », le conseiller doit le confirmer ;
//   illisible   — la donnée n'a pas pu être lue (droits, erreur) : jamais présenté comme rempli ;
//   sans_objet  — pas encore attendu à cette étape du parcours (ex. biens avant la recherche).
// État du client : « pret » (tous ok ou sans objet), « pas_pret » (au moins un manque),
// « a_verifier » (aucun manque, mais au moins un point à confirmer ou illisible), « hors_lancement »
// (aucun dossier en cours : rien à montrer dans l'espace client).
//
// Sources (aucun recalcul d'un chiffre déjà calculé ailleurs) :
//   - critères : mêmes règles que la vue portail_recherche, puis criteresRecherche() de l'espace client ;
//   - carte du conseiller : photoSure, lienTelephone, lienWhatsApp, lienRendezVous de l'espace client ;
//   - pièces : la liste lue par l'espace client (fonction portail_pieces_demandees : documents de la
//     collecte de l'étude patrimoniale, statut « Demandé ») ;
//   - étapes : clés et libellés du parcours (parcours.mjs), statuts actifs comme « Où en est votre projet ? ».
import { ETAPES_PARCOURS, STATUTS_ETAPE } from "../dossiers/parcours.mjs";
import { criteresRecherche } from "../../Portail/rechercheVue.mjs";
import { photoSure, lienTelephone, lienWhatsApp, lienRendezVous } from "../../Portail/conseillerVue.mjs";
import { documentsPertinents, estPertinent } from "../structurationCollecte.mjs";

export const POINTS_PRET = Object.freeze([
  { cle: "email", libelle: "Adresse e-mail" },
  { cle: "etape", libelle: "Étape en cours" },
  { cle: "action", libelle: "Prochaine action et échéance" },
  { cle: "criteres", libelle: "Critères de recherche" },
  { cle: "biens", libelle: "Biens triés pour le client" },
  { cle: "pieces", libelle: "Pièces demandées" },
  { cle: "conseiller", libelle: "Carte du conseiller" },
  { cle: "visible", libelle: "Dossier montré au client" },
].map((p) => Object.freeze(p)));

export const ETATS_POINT = Object.freeze(["ok", "manque", "a_confirmer", "illisible", "sans_objet"]);
export const ETATS_CLIENT = Object.freeze(["pret", "pas_pret", "a_verifier", "hors_lancement"]);
/** Libellé d'un état de point, le même sur la pastille de la fiche et dans le tableau « Préparation du lancement ». */
export const LIBELLES_ETAT_POINT = Object.freeze({ ok: "Fait", manque: "Manque", a_confirmer: "À confirmer", sans_objet: "Pas encore attendu", illisible: "Non vérifiable" });

/** Dossier « en cours » : comme l'espace client (un seul dossier non clos par client en base). */
export const STATUTS_DOSSIER_EN_COURS = Object.freeze(["ouvert", "actif", "suspendu"]);
/** Statuts d'étape où quelqu'un agit : ceux que « Où en est votre projet ? » montre comme étape actuelle. */
export const STATUTS_ETAPE_ACTIFS = Object.freeze(["en_cours", "en_attente", "bloquee"]);

const RANG = Object.freeze(Object.fromEntries(ETAPES_PARCOURS.map((e) => [e.cle, e.numero])));
const LIBELLE = Object.freeze(Object.fromEntries(ETAPES_PARCOURS.map((e) => [e.cle, e.libelle])));
const RANG_RECHERCHE = RANG.recherche;   // biens attendus à partir de la recherche
const RANG_DOCUMENTS = RANG.documents;   // liste de pièces attendue jusqu'aux documents compris

/** Statuts d'une pièce de la collecte déjà traitée (demandée au client, reçue ou validée). */
export const STATUTS_PIECE_TRAITEE = Object.freeze(["Demandé", "Reçu", "Validé", "À vérifier"]);

const RE_EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RE_NOMBRE = /^\s*[0-9]+(\.[0-9]+)?\s*$/;
const texte = (v) => (typeof v === "string" ? v.trim() : "");
const dateFr = (iso) => String(iso || "").slice(0, 10).split("-").reverse().join("/");
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
const libelleEtape = (cle) => LIBELLE[cle] || (cle ? String(cle).replace(/_/g, " ") : "Étape");
const point = (cle, etat, detail, qui = null) => ({ cle, libelle: POINTS_PRET.find((p) => p.cle === cle).libelle, etat, detail, qui });

/**
 * Ligne « Votre recherche » telle que la vue portail_recherche la donne au client (mêmes règles :
 * migration 20261210090000_portail_client_invest_recherche.sql). Le budget de la stratégie
 * (budget_max) passe avant celui de la fiche ; une valeur hors liste n'est pas montrée.
 */
export function ligneRechercheClient(client = {}) {
  const s = client && typeof client.strategie_data === "object" && client.strategie_data && !Array.isArray(client.strategie_data) ? client.strategie_data : {};
  const nombre = (v) => {
    if ((typeof v !== "number" && typeof v !== "string") || !RE_NOMBRE.test(String(v))) return null;
    const n = Number(String(v).trim());
    return n !== 0 ? n : null;
  };
  const dans = (v, liste) => (typeof v === "string" && liste.includes(v) ? v : null);
  const budgetFiche = typeof client.budget === "number" ? client.budget : Number(client.budget);
  return {
    budget: nombre(s.budget_max) ?? (Number.isFinite(budgetFiche) && budgetFiche > 0 ? budgetFiche : null),
    apport: nombre(s.apport),
    rendement_vise: nombre(s.rendement_min),
    zones: typeof s.zones === "string" ? (s.zones.trim().slice(0, 200) || null) : null,
    strategie: dans(s.objectif, ["Cash-flow", "Patrimoine", "Fiscalité", "Revente à terme", "Diversification", "Premier investissement"]),
    travaux_acceptes: dans(s.travaux_acceptes, ["Léger", "Moyen", "Lourd", "Création de lots", "À éviter"]),
  };
}

/** Documents de la collecte de l'étude patrimoniale (même chemin que portail_pieces_demandees). */
function documentsCollecte(structuration) {
  const docs = structuration?.donnees?.collecte?.documents;
  return Array.isArray(docs) ? docs.filter((d) => d && typeof d === "object") : [];
}

/**
 * Liste de contrôle d'UN client.
 * @param p.client        ligne invest_clients (id, nom, prenom, email, conseiller, budget, strategie_data)
 * @param p.dossiers      dossiers du client (id, statut, conseiller_id, portail_visible, date_ouverture)
 * @param p.etapes        étapes de ces dossiers (dossier_id, operation_id, etape, statut, prochaine_action, echeance, date_debut)
 * @param p.propositions  biens proposés au client (statut, montrer_client, motif_ecart) ; null = illisible
 * @param p.structuration dernière étude patrimoniale du client ({ donnees }) ou null s'il n'y en a pas
 * @param p.utilisateurs  collaborateurs (id, nom, actif)
 * @param p.carte         carte du conseiller du dossier (photo, telephone_pro, whatsapp, lien_rdv) ou null
 * @param p.lectures      { propositions, pieces, carte } : false = lecture refusée ou en erreur (illisible)
 * @param p.aujourdhui    date du jour « AAAA-MM-JJ »
 * @returns { clientId, nom, etat, titre, manquants, aConfirmer, responsable, dossierId, points: [{ cle, libelle, etat, detail, qui }] }
 */
export function pretPourPortail({ client = {}, dossiers = [], etapes = [], propositions = [], structuration = null, utilisateurs = [], carte = null, lectures = {}, aujourdhui } = {}) {
  const lu = { propositions: lectures.propositions !== false && Array.isArray(propositions), pieces: lectures.pieces !== false, carte: lectures.carte !== false };
  const dossiersClient = (Array.isArray(dossiers) ? dossiers : []).filter((d) => d && (client.id == null || d.client_id == null || d.client_id === client.id));
  const dossier = [...dossiersClient].filter((d) => STATUTS_DOSSIER_EN_COURS.includes(d.statut))
    .sort((a, b) => String(b.date_ouverture || "").localeCompare(String(a.date_ouverture || "")))[0] || null;
  const conseillerUtil = dossier?.conseiller_id ? (Array.isArray(utilisateurs) ? utilisateurs : []).find((u) => u && u.id === dossier.conseiller_id) || null : null;
  const responsable = texte(conseillerUtil?.nom) || texte(client.conseiller) || "le conseiller du dossier";
  const parConseiller = responsable;
  const nom = [texte(client.prenom), texte(client.nom)].filter(Boolean).join(" ") || "Client sans nom";

  const etapesDossier = dossier ? (Array.isArray(etapes) ? etapes : []).filter((e) => e && e.dossier_id === dossier.id && e.operation_id == null) : [];
  const actives = etapesDossier.filter((e) => STATUTS_ETAPE_ACTIFS.includes(e.statut)).sort((a, b) => (RANG[a.etape] ?? 99) - (RANG[b.etape] ?? 99));
  const inconnues = etapesDossier.filter((e) => !Object.prototype.hasOwnProperty.call(STATUTS_ETAPE, e.statut));
  const rangActuel = actives.length ? Math.max(...actives.map((e) => RANG[e.etape] ?? 0)) : null;
  const points = [];

  // 1. E-mail
  const email = texte(client.email);
  points.push(RE_EMAIL.test(email) ? point("email", "ok", email)
    : point("email", "manque", email ? `Adresse e-mail illisible (« ${email} ») : l'invitation ne pourrait pas partir.` : "Aucune adresse e-mail sur la fiche : l'invitation ne pourrait pas partir.",
      `${parConseiller} — fiche client, « Modifier le client »`));

  // 2. Étape en cours
  if (!dossier) {
    points.push(point("etape", "manque", "Aucun dossier en cours (ouvert, actif ou en pause) : il n'y a rien à montrer dans l'espace client.", `${parConseiller} — fiche client, onglet Dossier (missions)`));
  } else if (actives.length) {
    const noms = actives.map((e) => `${libelleEtape(e.etape)} (${(STATUTS_ETAPE[e.statut] || e.statut).toLowerCase()}${e.date_debut ? ` depuis le ${dateFr(e.date_debut)}` : ""})`).join(", ");
    points.push(point("etape", "ok", `${noms}${dossier.statut === "suspendu" ? " — dossier en pause : le client lira que son accompagnement est en pause" : ""}`));
  } else if (inconnues.length) {
    points.push(point("etape", "manque", `Étape au statut inconnu (« ${inconnues.map((e) => e.statut ?? "vide").join("», «")} ») : le client lirait « Votre projet suit son cours » sans savoir où il en est.`, `${parConseiller} — mission, suivi des étapes`));
  } else {
    points.push(point("etape", "manque", "Aucune étape en cours dans le dossier : le client lirait « Votre projet va bientôt démarrer » ou « Votre conseiller prépare la suite ».", `${parConseiller} — mission, suivi des étapes`));
  }

  // 3. Prochaine action et échéance (étapes en cours ; à défaut, étapes en attente ou bloquées)
  if (!actives.length) {
    points.push(point("action", "manque", "Pas d'étape en cours : la prochaine action et son échéance s'écrivent sur l'étape, une fois ouverte.", `${parConseiller} — mission, suivi des étapes`));
  } else if (!RE_DATE.test(String(aujourdhui || ""))) {
    points.push(point("action", "illisible", "Date du jour inconnue : impossible de dire si l'échéance est dépassée."));
  } else {
    const enCours = actives.filter((e) => e.statut === "en_cours");
    const cibles = enCours.length ? enCours : actives;
    const defauts = cibles.map((e) => {
      const m = [];
      if (!texte(e.prochaine_action)) m.push("aucune prochaine action écrite");
      if (!e.echeance) m.push("aucune échéance");
      else if (String(e.echeance).slice(0, 10) < aujourdhui) m.push(`échéance dépassée (${dateFr(e.echeance)})`);
      return m.length ? `${libelleEtape(e.etape)} : ${m.join(", ")}` : null;
    }).filter(Boolean);
    points.push(defauts.length
      ? point("action", "manque", `${defauts.join(" ; ")}.`, `${parConseiller} — mission, étape en cours`)
      : point("action", "ok", cibles.map((e) => `${libelleEtape(e.etape)} : « ${texte(e.prochaine_action)} » avant le ${dateFr(e.echeance)}`).join(" ; ")));
  }

  // 4. Critères de recherche (ce que la carte « Votre recherche » montrerait au client)
  const vue = criteresRecherche({ etat: "ok", lignes: [ligneRechercheClient(client)] });
  const montres = vue.etat === "pret" ? Object.fromEntries(vue.criteres.map((c) => [c.cle, c.valeur])) : {};
  const manquesCriteres = [];
  if (!montres.budget) manquesCriteres.push("budget");
  if (!montres.zones) manquesCriteres.push("zone recherchée");
  if (!montres.strategie && !montres.travaux_acceptes && !montres.rendement_vise) manquesCriteres.push("stratégie, travaux acceptés ou rendement visé (au moins un)");
  points.push(manquesCriteres.length
    ? point("criteres", "manque", `Manque : ${manquesCriteres.join(", ")}.${vue.etat === "pret" ? ` Le client verrait seulement : ${vue.criteres.map((c) => `${c.libelle.toLowerCase()} ${c.valeur}`).join(", ")}.` : " Le client lirait que ses critères de recherche ne sont pas encore définis."}`,
      `${parConseiller} — fiche client, carte « Dossier investisseur »`)
    : point("criteres", "ok", vue.criteres.map((c) => `${c.libelle} : ${c.valeur}`).join(" · ")));

  // 5. Biens triés
  if (!lu.propositions) {
    points.push(point("biens", "illisible", "Biens proposés illisibles : impossible de dire ce que le client verrait."));
  } else {
    const liste = propositions.filter(Boolean);
    const montresClient = liste.filter((p) => p.montrer_client === true);
    if (montresClient.length) {
      const ecartes = montresClient.filter((p) => String(p.statut || "").trim().toLowerCase() === "refusé").length;
      const caches = liste.length - montresClient.length;
      points.push(point("biens", "ok", `${pluriel(montresClient.length, "bien montré", "biens montrés")} au client${ecartes ? ` (dont ${ecartes} écarté${ecartes > 1 ? "s" : ""} avec sa raison)` : ""}${caches ? ` ; ${pluriel(caches, "autre bien non montré", "autres biens non montrés")}` : ""}.`));
    } else if (liste.length) {
      points.push(point("biens", "manque", `${pluriel(liste.length, "bien étudié", "biens étudiés")}, aucun montré au client : il verrait une rubrique vide. Cochez « Montrer au client » (montré, ou écarté avec sa raison).`,
        `${parConseiller} — mission, onglet « Recherche & biens »`));
    } else if (rangActuel !== null && rangActuel < RANG_RECHERCHE) {
      points.push(point("biens", "sans_objet", "La recherche de biens n'a pas commencé : le client lira qu'elle n'a pas encore commencé."));
    } else {
      points.push(point("biens", "a_confirmer", "Aucun bien étudié enregistré pour ce client : ni prêt, ni vide. Le client lira que son conseiller sélectionne des biens pour lui (pendant la recherche) ou que les biens étudiés n'ont pas encore été ajoutés à son espace — à confirmer, ou enregistrer les biens déjà étudiés.",
        `${parConseiller} — mission, onglet « Recherche & biens »`));
    }
  }

  // 6. Pièces demandées (liste lue par l'espace client)
  if (!lu.pieces) {
    points.push(point("pieces", "illisible", "Étude patrimoniale illisible avec vos droits : impossible de dire quelles pièces le client verrait."));
  } else {
    const docs = documentsCollecte(structuration);
    const statut = (d) => texte(d.statut);
    // Pièces obligatoires pour CE client : même règle que l'étude patrimoniale (docsRequisRecus) ;
    // le reste du catalogue (pièces complémentaires) peut rester « À demander ».
    const pertinents = documentsPertinents(structuration?.donnees);
    const requis = docs.filter((d) => d.required === true && statut(d) !== "Non applicable" && estPertinent(pertinents, d));
    const nonDemandees = requis.filter((d) => !STATUTS_PIECE_TRAITEE.includes(statut(d)));
    const aDemander = nonDemandees.length;
    const demandees = docs.filter((d) => statut(d) === "Demandé");
    const sansNom = demandees.filter((d) => !texte(String(d.id ?? "")) || !texte(d.label)).length;
    const visibles = demandees.length - sansNom;
    const ouPieces = `${parConseiller} — étude patrimoniale, collecte des documents`;
    if (aDemander || sansNom) {
      const m = [];
      if (aDemander) {
        const exemples = nonDemandees.slice(0, 3).map((d) => `« ${texte(d.label) || "pièce sans nom"} »`).join(", ");
        m.push(`${pluriel(aDemander, "pièce obligatoire", "pièces obligatoires")} pour ce client pas encore ${aDemander > 1 ? "demandées" : "demandée"} (${exemples}${aDemander > 3 ? "…" : ""}) : le client ne ${aDemander > 1 ? "les" : "la"} voit pas. Passez-les en « Demandé », ou en « Non applicable »`);
      }
      if (sansNom) m.push(`${pluriel(sansNom, "pièce demandée", "pièces demandées")} sans nom : le client ne ${sansNom > 1 ? "les" : "la"} voit pas`);
      points.push(point("pieces", "manque", `${m.join(" ; ")}.`, ouPieces));
    } else if (docs.length) {
      points.push(point("pieces", "ok", visibles ? `${pluriel(visibles, "pièce demandée", "pièces demandées")}, ${visibles > 1 ? "visibles" : "visible"} par le client.` : "Toutes les pièces repérées sont déjà reçues : rien à demander au client."));
    } else if (rangActuel !== null && rangActuel <= RANG_DOCUMENTS) {
      points.push(point("pieces", "manque", "Aucune liste de pièces alors que le dossier en est à la collecte : le client lirait « Votre conseiller ne vous a pas demandé de document ».", ouPieces));
    } else {
      points.push(point("pieces", "a_confirmer", "Aucune liste de pièces : le client lira « Votre conseiller ne vous a pas demandé de document pour le moment » — à confirmer.", ouPieces));
    }
  }

  // 7. Carte du conseiller (mêmes contrôles que la carte « Votre conseiller » de l'espace client)
  const ouCarte = "Un administrateur — Réglages Invest → Utilisateurs, carte du conseiller";
  if (!dossier) {
    points.push(point("conseiller", "manque", "Aucun dossier en cours : pas de conseiller à présenter au client.", `${parConseiller} — fiche client, onglet Dossier (missions)`));
  } else if (!dossier.conseiller_id) {
    points.push(point("conseiller", "manque", "Aucun conseiller sur le dossier : le client lirait « Votre conseiller vous sera présenté très bientôt ».", `${parConseiller} — mission, conseiller`));
  } else if (!lu.carte) {
    points.push(point("conseiller", "illisible", "Carte du conseiller vérifiable par un administrateur seulement (lecture réservée)."));
  } else if (!conseillerUtil || conseillerUtil.actif !== true) {
    points.push(point("conseiller", "manque", `Le conseiller du dossier${conseillerUtil ? ` (${texte(conseillerUtil.nom)})` : ""} est ${conseillerUtil ? "désactivé" : "introuvable"} : le client ne verrait aucun conseiller.`, `${parConseiller} — mission, conseiller`));
  } else {
    const k = carte || {};
    const m = [];
    if (!photoSure(k.photo)) m.push("photo");
    if (!lienTelephone(k.telephone_pro)) m.push("téléphone");
    if (!lienWhatsApp(k.whatsapp)) m.push("WhatsApp");
    if (!lienRendezVous(k.lien_rdv)) m.push("lien de prise de rendez-vous Google Agenda");
    points.push(m.length
      ? point("conseiller", "manque", `Carte de ${texte(conseillerUtil.nom)} incomplète : manque ${m.join(", ")}.`, ouCarte)
      : point("conseiller", "ok", `${texte(conseillerUtil.nom)} : photo, téléphone, WhatsApp et lien de rendez-vous.`));
  }

  // 8. Dossier montré au client
  if (!dossier) points.push(point("visible", "manque", "Aucun dossier en cours à montrer au client.", `${parConseiller} — fiche client, onglet Dossier (missions)`));
  else if (dossier.portail_visible === true) points.push(point("visible", "ok", "Le client voit son dossier et ses étapes."));
  else points.push(point("visible", "manque", "Dossier pas encore montré au client : il ne verrait ni ses étapes ni son avancement. Bouton « Montrer au client » de la mission (rien n'est envoyé au client).", `${parConseiller} — mission, « Portail client »`));

  const manquants = points.filter((p) => p.etat === "manque").length;
  const aConfirmer = points.filter((p) => p.etat === "a_confirmer" || p.etat === "illisible").length;
  const etat = !dossier ? "hors_lancement" : manquants ? "pas_pret" : aConfirmer ? "a_verifier" : "pret";
  return { clientId: client.id ?? null, nom, etat, titre: titrePret({ etat, manquants, aConfirmer }), manquants, aConfirmer, responsable, dossierId: dossier?.id ?? null, points };
}

/** Texte de la pastille. */
export function titrePret({ etat, manquants = 0, aConfirmer = 0 } = {}) {
  if (etat === "pret") return "Prêt pour le portail";
  if (etat === "hors_lancement") return "Pas de dossier en cours";
  if (etat === "pas_pret") return `${pluriel(manquants, "point manquant", "points manquants")}`;
  if (etat === "a_verifier") return `${pluriel(aConfirmer, "point à confirmer", "points à confirmer")}`;
  return "État inconnu";
}

/**
 * Liste de contrôle de TOUS les clients (tableau « Préparation du lancement », tâche 2).
 * @param p.clients, p.dossiers, p.etapes, p.propositions, p.structurations, p.utilisateurs  lignes de la base
 * @param p.cartes      cartes des conseillers ({ utilisateur_id, photo, telephone_pro, whatsapp, lien_rdv })
 * @param p.lectures    { propositions, pieces, carte } comme pretPourPortail
 * @param p.aujourdhui  « AAAA-MM-JJ »
 * Étude patrimoniale retenue : la plus récente par date de création (comme portail_pieces_demandees).
 */
export function pretPortailListe({ clients = [], dossiers = [], etapes = [], propositions = [], structurations = [], utilisateurs = [], cartes = [], lectures = {}, aujourdhui } = {}) {
  const groupe = (lignes, cle) => {
    const m = new Map();
    for (const l of Array.isArray(lignes) ? lignes : []) { if (!l) continue; if (!m.has(l[cle])) m.set(l[cle], []); m.get(l[cle]).push(l); }
    return m;
  };
  const dossiersPar = groupe(dossiers, "client_id");
  const propositionsPar = groupe(propositions, "client_id");
  const structPar = groupe(structurations, "client_id");
  const cartesPar = new Map((Array.isArray(cartes) ? cartes : []).filter(Boolean).map((k) => [k.utilisateur_id, k]));
  return (Array.isArray(clients) ? clients : []).filter(Boolean).map((client) => {
    const ds = dossiersPar.get(client.id) || [];
    const ids = new Set(ds.map((d) => d.id));
    const struct = [...(structPar.get(client.id) || [])].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")))[0] || null;
    const enCours = ds.filter((d) => STATUTS_DOSSIER_EN_COURS.includes(d.statut)).sort((a, b) => String(b.date_ouverture || "").localeCompare(String(a.date_ouverture || "")))[0];
    return pretPourPortail({
      client, dossiers: ds, etapes: (Array.isArray(etapes) ? etapes : []).filter((e) => e && ids.has(e.dossier_id)),
      propositions: lectures.propositions === false ? null : (propositionsPar.get(client.id) || []), structuration: struct, utilisateurs,
      carte: enCours?.conseiller_id ? cartesPar.get(enCours.conseiller_id) || null : null, lectures, aujourdhui,
    });
  });
}

/**
 * Synthèse : combien de clients prêts, et, pour chaque point, combien de clients le ratent.
 * Les clients « hors lancement » (aucun dossier en cours) sont comptés à part et n'entrent pas dans
 * les compteurs par point.
 */
export function synthesePretPortail(resultats = []) {
  const liste = (Array.isArray(resultats) ? resultats : []).filter(Boolean);
  const concernes = liste.filter((r) => r.etat !== "hors_lancement");
  const compte = (etat) => liste.filter((r) => r.etat === etat).length;
  return {
    total: liste.length,
    horsLancement: compte("hors_lancement"),
    concernes: concernes.length,
    pret: compte("pret"),
    pasPret: compte("pas_pret"),
    aVerifier: compte("a_verifier"),
    parPoint: POINTS_PRET.map(({ cle, libelle }) => {
      const etats = concernes.map((r) => r.points.find((p) => p.cle === cle)?.etat);
      return { cle, libelle, manque: etats.filter((e) => e === "manque").length, aConfirmer: etats.filter((e) => e === "a_confirmer").length,
        illisible: etats.filter((e) => e === "illisible").length, ok: etats.filter((e) => e === "ok" || e === "sans_objet").length };
    }),
  };
}
