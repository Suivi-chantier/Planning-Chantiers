// src/Portail/friseVue.mjs — frise d'avancement de l'espace client (/espace-client) : « Étape N sur M »
// dans « Où en est votre projet ? » et repères de la liste des étapes de la carte « Votre projet »
// (tâche 4c du lancement du portail, constat U1 de l'audit).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les données arrivent en paramètre :
// les blocs d'ouEnEstLeProjet() (le MÊME calcul que le haut de page : même étape actuelle) et la section des
// étapes déjà lue par l'écran (vue portail_etapes). Façade front : ./friseVue.js.
//
// Règles :
//   - les étapes comptées sont les étapes RÉELLES du dossier, dans l'ordre du parcours (ordreEtape), avec les
//     noms de libelleEtape() ; une étape « Sans objet » (non_applicable) n'est PAS comptée : elle ne fait pas
//     partie du parcours de ce client, la compter afficherait « Étape 3 sur 11 » pour un parcours de 9 étapes ;
//     elle reste dans la liste de « Votre projet », grisée, sans numéro ;
//   - « Étape N sur M » seulement quand « Où en est » affiche une étape en cours connue (état « en_cours ») :
//     N est le rang de CETTE étape (celle du titre du haut de page). Étape inconnue, aucune étape en cours,
//     entre deux étapes : la frise ne devine pas, elle dit ce qui est sûr (« 3 étapes terminées sur 11 ») ;
//   - accompagnement terminé : « Accompagnement terminé » (barre pleine seulement si chaque étape comptée est
//     réellement terminée, sinon pas de barre) ; arrêté : pas de frise (le haut de page le dit) ;
//   - pas de dossier montré, erreur de lecture, aucune étape comptée : pas de frise (jamais « Étape 0 sur 0 »,
//     jamais une frise vide) ; l'erreur reste affichée par « Où en est » et « Votre projet ».
import { ordreEtape, libelleEtape, statutEtape } from "./portailVue.mjs";

/** Repère d'une étape : fait, actuelle (celle du haut de page), en_cours (en parallèle), attente, a_venir, sans_objet, inconnu. */
const MARQUE_STATUT = Object.freeze({
  terminee: "fait", en_cours: "en_cours", en_attente: "attente", bloquee: "attente", a_venir: "a_venir", non_applicable: "sans_objet",
});
export const marqueStatut = (statut) => MARQUE_STATUT[statut] ?? "inconnu";

/** Textes lus par le client (repères et légende). */
export const TEXTES_FRISE = Object.freeze({
  termine: "Accompagnement terminé",
  actuelle: "Étape actuelle",
  etapeInconnue: "étape à préciser par votre conseiller",
});

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/**
 * Étapes d'un dossier, triées et repérées.
 * @param etapes  lignes de portail_etapes du dossier ({ id, etape, statut, … })
 * @param bloc    bloc d'ouEnEstLeProjet() de ce dossier, ou null (dossier non affiché en haut de page)
 * @returns [{ id, cle, titre, statut (libellé client), ton, marque, numero (1…M, null si sans objet) }]
 */
export function etapesReperees(etapes, bloc = null) {
  const triees = [...(Array.isArray(etapes) ? etapes : [])].sort((a, b) => ordreEtape(a.etape) - ordreEtape(b.etape));
  // Même étape actuelle que le haut de page : la première étape active, seulement quand elle est connue (« en_cours »).
  const actuelle = bloc?.etat === "en_cours" ? triees.find((e) => ["en_cours", "en_attente", "bloquee"].includes(e.statut) && e.etape === bloc.cle) : null;
  let numero = 0;
  return triees.map((e) => {
    const [statut, ton] = statutEtape(e.statut);
    const m = marqueStatut(e.statut);
    return { id: e.id, cle: e.etape, titre: libelleEtape(e.etape), statut, ton,
      marque: actuelle && e === actuelle ? "actuelle" : m, numero: m === "sans_objet" ? null : ++numero };
  });
}

/**
 * Frise d'un bloc « Où en est votre projet ? ».
 * @returns null (pas de frise) ou { compteur, legende: [{ marque, texte }], barre: bool, segments: [{ id, titre, marque, numero }], total, faites,
 *          numero (N de « Étape N sur M », null quand rien n'est sûr) }
 */
export function friseDuBloc(bloc, etapes) {
  if (!bloc || !bloc.dossierId || ["indisponible", "arrete"].includes(bloc.etat)) return null;
  const reperees = etapesReperees(etapes, bloc);
  // Étape que le portail ne connaît pas (ordreEtape 99) : jamais sa clé brute dans la frise.
  const segments = reperees.filter((e) => e.marque !== "sans_objet")
    .map(({ id, cle, titre, marque, numero }) => ({ id, titre: ordreEtape(cle) === 99 ? TEXTES_FRISE.etapeInconnue : titre, marque, numero }));
  const total = segments.length;
  if (!total) return null;
  const compte = (...m) => segments.filter((s) => m.includes(s.marque)).length;
  const faites = compte("fait");
  const sansObjet = reperees.length - total;
  const legende = [
    ["fait", faites && pluriel(faites, "terminée", "terminées")],
    ["en_cours", compte("actuelle", "en_cours") && `${compte("actuelle", "en_cours")} en cours`],
    ["attente", compte("attente") && `${compte("attente")} en attente`],
    ["a_venir", compte("a_venir") && `${compte("a_venir")} à venir`],
    ["sans_objet", sansObjet && pluriel(sansObjet, "étape sans objet non comptée", "étapes sans objet non comptées")],
    ["inconnu", compte("inconnu") && pluriel(compte("inconnu"), "étape à préciser", "étapes à préciser")],
  ].filter(([, texte]) => texte).map(([marque, texte]) => ({ marque, texte }));
  const base = { segments, total, faites, numero: null, barre: true, legende };

  if (bloc.etat === "termine") {
    const toutFait = faites === total;
    return { ...base, compteur: TEXTES_FRISE.termine, barre: toutFait, legende: toutFait ? [{ marque: "fait", texte: pluriel(total, "étape terminée", "étapes terminées") }] : [] };
  }
  const actuelle = segments.find((s) => s.marque === "actuelle");
  if (actuelle) return { ...base, numero: actuelle.numero, compteur: `Étape ${actuelle.numero} sur ${total}` };
  // Étape inconnue, aucune étape en cours, entre deux étapes, pas commencé : rien n'est deviné.
  if (!faites) return { ...base, compteur: `Votre accompagnement compte ${pluriel(total, "étape", "étapes")}` };
  return { ...base, compteur: `${pluriel(faites, "étape terminée", "étapes terminées")} sur ${total}` };
}

/**
 * Frises et repères pour tout l'écran, à partir des MÊMES blocs que le haut de page.
 * @param blocs   ouEnEstLeProjet()
 * @param etapes  section portail_etapes de l'écran ({ etat, lignes })
 * @returns { frises: { [dossierId]: frise|null }, reperes: (dossierId) => etapesReperees() }
 */
export function friseEspace({ blocs, etapes } = {}) {
  const lignes = etapes?.etat === "ok" && Array.isArray(etapes.lignes) ? etapes.lignes : [];
  const de = (id) => lignes.filter((e) => e.dossier_id === id);
  const parDossier = Object.fromEntries((Array.isArray(blocs) ? blocs : []).filter((b) => b?.dossierId).map((b) => [b.dossierId, b]));
  const frises = Object.fromEntries(Object.entries(parDossier).map(([id, b]) => [id, etapes?.etat === "erreur" ? null : friseDuBloc(b, de(id))]));
  return { frises, reperes: (id) => etapesReperees(de(id), parDossier[id] || null) };
}
