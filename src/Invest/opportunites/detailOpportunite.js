// src/Invest/opportunites/detailOpportunite.js — lectures et écritures en base
// de l'écran détail d'une opportunité (tâche 8). Les décisions (transitions,
// checklist, empreinte, validation) sont dans les modules purs voisins ; ici,
// uniquement les appels Supabase et l'horloge.
import { simulationsDuBien, construireSource, completerDonnees, saisiesBrutesDeVersion } from "./sourceOpportunite.js";
import { ecartsSource, majEcartsNecessaire } from "./empreinte.js";
import { patchTransition, evenementTransition, STATUT_APRES_NOUVELLE_VERSION, verifierNouvelleVersion, detailEvenementNouvelleVersion, rappelsNouvelleVersion, estRetourArriere, verifierRetourArriere, rappelsRetourArriere } from "./transitions.js";
import { preparerValidation, numeroNouvelleVersion } from "./validation.js";
import { peutReprendreSource, reprendreDepuisSource, avertissementsNouvelleVersion } from "./repriseSource.js";
import { lireReglages } from "./supports/reglagesSupabase.js";
import { contactAFiger, refusValidationContact } from "./supports/carteConseiller.js";
import { lireConseillerDuBien } from "./supports/carteConseillerSupabase.js";
import { nomsInteretsReserves, nomsInteretsActifs } from "./interets.js";
import { chargerInteressesOpportunite } from "./interetsSupabase.js";

export const STATUTS_TEXTES_MODIFIABLES = ["a_preparer", "en_preparation", "en_attente_validation"];
export const STATUTS_BROUILLON_MODIFIABLE = ["a_preparer", "en_preparation"];

export const maintenant = () => new Date().toISOString();
export const aujourdhui = () => maintenant().slice(0, 10);

const msg = (e) => e?.message || "Erreur inconnue";

/** Charge l'opportunité, ses versions, le bien, la simulation source et le journal. */
export async function chargerDetail(supabase, id) {
  const { data: opp, error } = await supabase.from("invest_opportunites").select("*").eq("id", id).single();
  if (error || !opp) return { erreur: msg(error) || "Opportunité introuvable" };
  const [versionsR, bienR, evR, usersR] = await Promise.all([
    supabase.from("invest_opportunite_versions").select("*").eq("opportunite_id", id).order("numero", { ascending: false }),
    supabase.from("invest_biens").select("*").eq("id", opp.bien_id).single(),
    supabase.from("invest_opportunite_evenements").select("*").eq("opportunite_id", id).order("created_at", { ascending: false }).limit(100),
    supabase.from("utilisateurs").select("id,nom,email"),
  ]);
  if (versionsR.error) return { erreur: msg(versionsR.error) };
  const bien = bienR.data || null;
  const simulation = bien ? simulationsDuBien(bien).find((s) => s.id === opp.simulation_id) || null : null;
  return {
    opp, versions: versionsR.data || [], bien, simulation,
    evenements: evR.data || [],
    utilisateurs: new Map((usersR.data || []).map((u) => [u.id, u])),
  };
}

async function evenement(supabase, opportuniteId, type, detail, auteur) {
  const { error } = await supabase.from("invest_opportunite_evenements").insert({ opportunite_id: opportuniteId, type, detail: detail || {}, auteur: auteur || null });
  return error ? msg(error) : null;
}

/**
 * À l'ouverture d'une opportunité validée ou en commercialisation : compare la
 * source actuelle à la version courante. S'il y a un écart : a_actualiser = true,
 * ecarts rempli, événement « ecart_detecte ». Renvoie { ecarts, ecrit }.
 */
export async function detecterEcarts(supabase, detail, auteurId) {
  const { opp, versions, bien, simulation } = detail;
  if (!["validee", "en_commercialisation"].includes(opp.statut)) return { ecarts: opp.ecarts || [], ecrit: false };
  const courante = versions.find((v) => v.id === opp.version_courante_id);
  if (!courante || !courante.validee_le) return { ecarts: opp.ecarts || [], ecrit: false };
  const ecarts = ecartsSource(courante.donnees, bien, simulation);
  if (!majEcartsNecessaire(opp, ecarts)) return { ecarts: opp.ecarts || [], ecrit: false };
  const { error } = await supabase.from("invest_opportunites").update({ a_actualiser: true, ecarts }).eq("id", opp.id);
  if (error) return { ecarts, ecrit: false, erreur: msg(error) };
  await evenement(supabase, opp.id, "ecart_detecte", { version: courante.numero, champs: ecarts.map((e) => e.champ) }, auteurId);
  return { ecarts, ecrit: true };
}

/**
 * Change le statut et inscrit l'événement au journal. Retour en arrière (tâche 3d) :
 * `options` = { motif, role } obligatoires, contrôlés ici aussi (refus avant toute écriture).
 */
export async function changerStatut(supabase, opp, vers, auteurId, options = {}) {
  if (estRetourArriere(opp.statut, vers)) {
    const v = verifierRetourArriere({ opportunite: opp, utilisateur: { role: options.role } }, vers, options.motif);
    if (!v.ok) return { ok: false, erreur: v.raisons.join(" ") };
  }
  const { error } = await supabase.from("invest_opportunites").update(patchTransition(opp, vers)).eq("id", opp.id);
  if (error) return { ok: false, erreur: msg(error) };
  const e = evenementTransition(opp, vers, auteurId, { motif: options.motif });
  const erreurJournal = await evenement(supabase, opp.id, e.type, e.detail, auteurId);
  return { ok: true, avertissement: erreurJournal ? `Statut changé, mais l'événement n'a pas pu être inscrit au journal : ${erreurJournal}` : null };
}

/**
 * Tâche 3d : retour en arrière (même écriture que changerStatut), puis rappels.
 * Rien n'est modifié automatiquement sur les intérêts : après « Annuler la
 * réservation », on lit ceux encore « Réservé » pour le rappel. Une lecture en
 * échec est dite (rappel « liste illisible »), jamais lue comme « aucun ».
 */
export async function retourArriere(supabase, opp, vers, utilisateur, motif) {
  const r = await changerStatut(supabase, opp, vers, utilisateur?.id, { motif, role: utilisateur?.role });
  if (!r.ok) return { ...r, rappels: [] };
  let noms = [];
  if (opp.statut === "reservee") {
    const l = await chargerInteressesOpportunite(supabase, opp.id);
    noms = l.ok ? nomsInteretsReserves(l.interets, l.prospects, l.clients) : null;
  }
  const rappels = rappelsRetourArriere(opp.statut, vers, { nomsInteretsReserves: noms });
  return { ok: true, avertissement: r.avertissement, rappels };
}

export async function enregistrerTextes(supabase, opp, textes, auteurId) {
  const lignes = (t) => String(t || "").split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter(Boolean);
  const patch = {
    titre: String(textes.titre || "").trim() || null, accroche: String(textes.accroche || "").trim() || null,
    description: String(textes.description || "").trim() || null, secteur_public: String(textes.secteur_public || "").trim() || null,
    points_forts: lignes(textes.points_forts), risques: lignes(textes.risques),
  };
  const { error } = await supabase.from("invest_opportunites").update(patch).eq("id", opp.id);
  if (error) return { ok: false, erreur: msg(error) };
  await evenement(supabase, opp.id, "textes", {}, auteurId);
  return { ok: true };
}

/** Complète le brouillon (postes et valeurs de lots) ; recalcule. */
export async function completerBrouillon(supabase, opp, brouillon, { saisies, valeursLots }, auteurId) {
  const donnees = completerDonnees(brouillon.donnees, { saisies, valeursLots });
  const { error } = await supabase.from("invest_opportunite_versions").update({ donnees }).eq("id", brouillon.id);
  if (error) return { ok: false, erreur: msg(error) };
  await evenement(supabase, opp.id, "completion", { version: brouillon.numero }, auteurId);
  return { ok: true };
}

export async function enregistrerCases(supabase, brouillon, manuel) {
  const { error } = await supabase.from("invest_opportunite_versions").update({ checklist: manuel }).eq("id", brouillon.id);
  return error ? { ok: false, erreur: msg(error) } : { ok: true };
}

/**
 * Version n+1 brouillon, recalculée depuis le bien et la simulation actuels.
 * Deux cas (voir verifierNouvelleVersion) : actualisation (le bien a changé) ou
 * à la demande (tâche 3e, admin et direction). La version validée n'est pas
 * touchée ; textes, photos et configuration des supports (sur l'opportunité)
 * sont repris tels quels.
 */
export async function preparerNouvelleVersion(supabase, detail, utilisateur) {
  const { opp, versions, bien, simulation } = detail;
  const autorisation = verifierNouvelleVersion(opp, { role: utilisateur?.role });
  if (!autorisation.ok) return { ok: false, erreur: autorisation.raisons.join(" ") };
  if (!simulation) return { ok: false, erreur: "La simulation source est introuvable : impossible de recalculer." };
  const courante = versions.find((v) => v.id === opp.version_courante_id) || versions[0];
  const source = construireSource({
    bien, simulation, strategie: opp.strategie,
    saisies: saisiesBrutesDeVersion(courante?.donnees), valeursLots: Array.isArray(courante?.donnees?.valeurs_lots) ? courante.donnees.valeurs_lots : null,
  });
  const numero = numeroNouvelleVersion(versions);
  const { data: ver, error } = await supabase.from("invest_opportunite_versions")
    .insert({ opportunite_id: opp.id, numero, donnees: source.donnees, preparee_par: utilisateur.id, validee_le: null }).select("id").single();
  if (error || !ver) return { ok: false, erreur: msg(error) };
  const { error: e2 } = await supabase.from("invest_opportunites").update({ statut: STATUT_APRES_NOUVELLE_VERSION }).eq("id", opp.id);
  if (e2) return { ok: false, erreur: msg(e2) };
  const erreurJournal = await evenement(supabase, opp.id, "nouvelle_version", detailEvenementNouvelleVersion({ opp, numero, depuis: courante?.numero ?? null, motif: autorisation.motif }), utilisateur.id);
  const avertissements = avertissementsNouvelleVersion({ opportunite: opp, bien, simulation });
  if (erreurJournal) avertissements.push(`Nouvelle version créée, mais l'événement n'a pas pu être inscrit au journal : ${erreurJournal}`);
  return { ok: true, numero, motif: autorisation.motif, avertissements, rappels: rappelsNouvelleVersion(opp, numero) };
}

/**
 * Tâche 3e : noms des intéressés encore actifs, rappelés dans la confirmation
 * d'une nouvelle version en commercialisation. null si la liste est illisible.
 */
export async function lireInteressesActifs(supabase, opportuniteId) {
  const l = await chargerInteressesOpportunite(supabase, opportuniteId);
  return l.ok ? nomsInteretsActifs(l.interets, l.prospects, l.clients) : null;
}

/** Valide la version brouillon : la fige, remplace l'ancienne, met à jour l'opportunité. */
export async function validerVersion(supabase, detail, brouillon, utilisateur, checklist, { confirmationPreparateur = false } = {}) {
  const { opp, versions, bien, simulation } = detail;
  const instant = maintenant();
  // Réglages admin (variante, mentions, coordonnées, durée de validité) : figés dans la version.
  // Lecture impossible : on refuse plutôt que de figer des réglages par défaut en silence.
  const reglages = await lireReglages(supabase);
  if (!reglages.disponible) return { ok: false, raisons: ["Les réglages des modèles n'ont pas pu être lus : réessayez dans un instant."] };
  // Carte du conseiller du bien (tâche 3h réseaux) : lue maintenant et figée avec la version.
  // Rôle qui ne peut pas la lire, ou lecture en échec : refus (jamais des coordonnées générales figées en silence).
  const refusContact = refusValidationContact({ role: utilisateur?.role, texteConseiller: bien?.conseiller_profero });
  if (refusContact) return { ok: false, raisons: [refusContact] };
  const lecture = await lireConseillerDuBien(supabase, { bien, role: utilisateur?.role });
  if (!lecture.ok) return { ok: false, raisons: [`La carte du conseiller du bien n'a pas pu être lue (${lecture.erreur}) : réessayez dans un instant.`] };
  const contact = contactAFiger({ lecture, general: reglages.coordonnees });
  const prep = preparerValidation({ opportunite: opp, version: brouillon, bien, simulation, utilisateur, checklist, maintenant: instant, confirmationPreparateur, reglages, contact });
  if (!prep.ok) return { ok: false, raisons: prep.raisons };
  const { error } = await supabase.from("invest_opportunite_versions").update(prep.version).eq("id", brouillon.id);
  if (error) return { ok: false, raisons: [`La base a refusé la validation : ${msg(error)}`] };
  const ancienne = versions.find((v) => v.id === opp.version_courante_id && v.id !== brouillon.id && v.validee_le);
  if (ancienne) await supabase.from("invest_opportunite_versions").update({ remplacee_par: brouillon.id }).eq("id", ancienne.id);
  const { error: e2 } = await supabase.from("invest_opportunites")
    .update({ ...patchTransition(opp, "validee"), version_courante_id: brouillon.id, a_actualiser: false, ecarts: [] }).eq("id", opp.id);
  if (e2) return { ok: false, raisons: [msg(e2)] };
  await evenement(supabase, opp.id, "validation", { version: brouillon.numero, valide_jusquau: prep.version.valide_jusquau, empreinte: prep.version.empreinte_source, contact: contact.source }, utilisateur.id);
  if (prep.parPreparateur) await evenement(supabase, opp.id, "validation_par_preparateur", { version: brouillon.numero }, utilisateur.id);
  return { ok: true };
}

/**
 * Brouillon uniquement : relit le bien et la simulation source actuels, recalcule
 * les données en conservant les postes complétés à la main, écrit l'événement
 * « reprise_source ». Une version validée est refusée (voir « Préparer une
 * nouvelle version »). Renvoie { ok, avertissements } ou { ok: false, erreur }.
 */
export async function reprendreSource(supabase, detail, brouillon, auteurId) {
  const { opp, bien, simulation } = detail;
  const p = peutReprendreSource({ version: brouillon, simulation, statut: opp.statut });
  if (!p.ok) return { ok: false, erreur: p.raison };
  const r = reprendreDepuisSource({ donnees: brouillon.donnees, bien, simulation, strategie: opp.strategie });
  const { error } = await supabase.from("invest_opportunite_versions").update({ donnees: r.donnees }).eq("id", brouillon.id);
  if (error) return { ok: false, erreur: msg(error) };
  // En attente de validation, les chiffres ne sont plus ceux qui allaient être validés : retour en préparation.
  if (opp.statut === "en_attente_validation") {
    const { error: e2 } = await supabase.from("invest_opportunites").update(patchTransition(opp, "en_preparation")).eq("id", opp.id);
    if (e2) return { ok: false, erreur: msg(e2) };
    const e = evenementTransition(opp, "en_preparation", auteurId);
    await evenement(supabase, opp.id, e.type, e.detail, auteurId);
  }
  await evenement(supabase, opp.id, "reprise_source", { version: brouillon.numero, postes_conserves: r.conserves.length }, auteurId);
  return { ok: true, avertissements: r.avertissements, conserves: r.conserves.length };
}
