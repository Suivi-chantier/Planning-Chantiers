// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — assistant IA (tâche 17) : conduite d'une question et
// décision sur une action (service.py et execute.py de Profero Plan).
//
// Une question : contrôle du budget de l'étude AVANT chaque appel (journal
// division_assistant_appels) → appel du modèle via /api/ai → exécution des
// outils de LECTURE (couche de données division_*, moteurs existants) et
// préparation des PROPOSITIONS (contrôle à blanc) → résultats renvoyés au
// modèle, au plus 6 tours d'outils. Chaque appel est journalisé (succès ou
// échec). Les propositions sont enregistrées « en attente » à la fin de la
// question ; la conversation (messages affichés + transcription complète) est
// enregistrée dans division_assistant_conversations.
//
// Une action n'est appliquée qu'à la confirmation EXPLICITE de l'utilisateur,
// par les fonctions existantes : executerActionPlan (plan), enregistrement des
// réglages des règles, générateur de découpes + enregistrerGeneration. Toute
// divergence avec la version de base de la proposition → action « périmée »,
// rien n'est écrit.
//
// Dépendances injectées (`deps`) : client Supabase, appelerModele (réseau,
// remplaçable par une réponse simulée), lancerGenerateur (Web Worker).
// ─────────────────────────────────────────────────────────────────────────────
import {
  couperResultat, FOURNISSEUR, instructionSysteme, libelleOutil, ligneContexte, limitesEffectives, MODELE, OUTILS_PAR_NOM, precontrole,
  reduireHistorique, REGLAGES, reserveAppel, validerArguments, VERSION_SYSTEME, versMessagesModele, DEVISE,
} from "./protocole.mjs";
import {
  ErreurOutil, NON_FIABLE, NOTE_PROPOSITION, niveauDe, proposerGeneration, proposerOperationsPlan, proposerReglesPro, reglagesAEnregistrer,
  proposerUsages, varianteDe, vueComparaison, vueContexte, vueEvaluationRegles, vueContraintes, vueDonneesManquantes, vueRegles, vueReleve, vueScenariosVariantes, vueVariante,
} from "./outils.mjs";
import {
  consommationDepuis, creerConversation, deciderAction, enregistrerMessages, journaliserAppel, listerActions, listerConversations,
  lireLimites, proposerAction,
} from "../donnees/assistantDonnees.js";
import { listerBatiments, listerNiveaux } from "../donnees/etudesDonnees.js";
import { statutsNiveauxEtude } from "../donnees/niveauxDonnees.js";
import { listerValidations, lireVersionCourante } from "../donnees/planDonnees.js";
import { lirePdfNiveau } from "../donnees/pdfImapperDonnees.js";
import { rapprocherPdfPlan } from "../ecrans/plan/pdfImapperPlan.mjs";
import { piecesAssistant, tableNomsAffichage } from "./nomsAssistant.mjs";
import { calculUsages, executerGenerationUsages, executerRedecoupage, executerUsages, reglesVariante, varianteEtude } from "./variantes.js";
import { lireFicheReleve, lireReglagesGammes, lireReglagesReglesPro, enregistrerReglagesReglesPro } from "../donnees/reglagesDonnees.js";
import { enregistrerGeneration, listerGenerations, listerVariantes, lireScenarios } from "../donnees/scenariosDonnees.js";
import { executerActionPlan } from "../donnees/editionPlanDonnees.js";
import { vueFiche } from "../releve/fiches.mjs";
import { argumentsGenerateur, messageRefus, versEnregistrement } from "../ecrans/decoupes/decoupes.mjs";
import { PRO_RULESET_VERSION } from "../regles/proReferentiel.mjs";

const enCours = new Set(); // une question à la fois par étude (ASSISTANT_BUSY)
const echec = (message) => { throw new ErreurOutil(message); };
const lu = (r, quoi) => (r.erreur ? echec(`${quoi} illisible(s) : ${r.erreur}`) : r);

/** État de l'assistant d'une étude : limites, consommation du jour, dernière conversation et ses actions. */
export async function chargerAssistant(client, etudeId) {
  const [l, c, conv] = await Promise.all([lireLimites(client, etudeId), consommationDepuis(client, etudeId), listerConversations(client, etudeId)]);
  const conversation = conv.conversations[0] || null;
  const actions = conversation ? await listerActions(client, conversation.id) : { actions: [], erreur: null };
  return {
    limites: limitesEffectives(l.limites), conso: c.erreur ? null : c, conversation, actions: actions.actions,
    erreur: l.erreur || c.erreur || conv.erreur || actions.erreur || null,
  };
}

// ── Outils ───────────────────────────────────────────────────────────────────

/** Données de l'étude lues une fois par question (bâtiments, niveaux, statuts). */
async function contexteEtude(client, etudeId) {
  const [b, n, s] = await Promise.all([listerBatiments(client, etudeId), listerNiveaux(client, etudeId), statutsNiveauxEtude(client, etudeId)]);
  return { batiments: lu(b, "Bâtiments").batiments, niveaux: lu(n, "Niveaux").niveaux, statuts: lu(s, "Statuts des niveaux").parNiveau };
}

async function versionNiveau(client, niveau) {
  const v = lu(await lireVersionCourante(client, niveau.id), "Plan du niveau").version;
  return v;
}

/** Rapport de préparation du générateur (même calcul que l'onglet Découpes) → { preparation, erreur }. */
async function preparationNiveau(deps, etudeId, niveau, version) {
  if (!version) return { preparation: null, erreur: "aucun plan pour ce niveau" };
  const [val, g] = await Promise.all([listerValidations(deps.client, niveau.id), lireReglagesGammes(deps.client, etudeId)]);
  if (val.erreur || g.erreur) return { preparation: null, erreur: val.erreur || g.erreur };
  const r = await deps.lancerGenerateur("preparation", argumentsGenerateur("preparation",
    { etat: version.etat, niveau, version, validations: val.validations, configGammes: g.ligne?.config || null }));
  return r.ok ? { preparation: r.resultat, erreur: null } : { preparation: null, erreur: r.erreur };
}

const revisionCourante = (v) => v.revisions.find((r) => r.revision === v.current_revision);
/** get_variant (_variant_summary) sur la variante lue par le service des variantes (état relu par etatDepuisBase). */
const resumeVariante = (ligne, variante) => {
  const cur = revisionCourante(variante);
  return vueVariante({ variante: ligne, revision: cur ? { etat: cur.state, evaluation: cur.evaluation } : null });
};

async function lecture(deps, nom, args, q) {
  const { client } = deps;
  const etudeId = q.etude.id;
  const ctx = q.ctx || (q.ctx = await contexteEtude(client, etudeId));
  if (nom === "get_project_context") return vueContexte({ etude: q.etude, ...ctx, ui: q.ui });
  if (nom === "get_rules") return vueRegles(lu(await lireReglagesReglesPro(client, etudeId), "Réglages des règles").ligne);
  const cible = { etudeId, niveaux: ctx.niveaux };
  if (nom === "get_variant") {
    const { ligne, variante } = await varianteEtude(client, { ...cible, id: varianteDe(q.ui, args.variant_id) });
    return resumeVariante(ligne, variante);
  }
  if (nom === "evaluate_rules") {
    const r = await reglesVariante(deps, { ...cible, id: varianteDe(q.ui, args.variant_id) });
    return vueEvaluationRegles(r.variante, r.evaluation);
  }
  if (nom === "compare_variants") {
    const items = [];
    for (const id of args.variant_ids) {
      const { ligne, variante } = await varianteEtude(client, { ...cible, id });
      items.push({ variante, resume: resumeVariante(ligne, variante), evaluation: (await reglesVariante(deps, { ...cible, id })).evaluation });
    }
    return vueComparaison(items);
  }
  if (nom === "get_missing_data") {
    const idv = args.variant_id || q.ui?.variant_id;
    const ev = idv ? await reglesVariante(deps, { ...cible, id: idv }) : null;
    const niv = niveauDe(ctx.niveaux, q.ui, args.level_id || ev?.niveau.id);
    const version = await versionNiveau(client, niv);
    const p = await preparationNiveau(deps, etudeId, niv, version);
    return vueDonneesManquantes({ niveau: niv, preparation: p.preparation, erreurPreparation: p.erreur, evaluation: ev?.evaluation });
  }
  const niveau = niveauDe(ctx.niveaux, q.ui, args.level_id);
  if (nom === "list_scenarios_and_variants") {
    const gens = lu(await listerGenerations(client, niveau.id), "Recherches").generations.slice(0, 3);
    const generations = [];
    for (const ligne of gens) generations.push({ ligne, scenarios: lu(await lireScenarios(client, ligne.id), "Scénarios").scenarios });
    return vueScenariosVariantes({ niveau, generations, variantes: lu(await listerVariantes(client, niveau.id), "Variantes").variantes });
  }
  if (nom === "get_survey") {
    const [fn, fb] = await Promise.all([lireFicheReleve(client, { etudeId, portee: "LEVEL", cibleId: niveau.id }),
      lireFicheReleve(client, { etudeId, portee: "BUILDING", cibleId: niveau.batiment_id })]);
    return vueReleve({ niveau, ficheNiveau: vueFiche("LEVEL", niveau.id, lu(fn, "Fiche du niveau").ligne),
      ficheBatiment: vueFiche("BUILDING", niveau.batiment_id, lu(fb, "Fiche du bâtiment").ligne) });
  }
  const version = await versionNiveau(client, niveau);
  const p = await preparationNiveau(deps, etudeId, niveau, version);
  if (nom === "get_constraints") return vueContraintes({ niveau, etat: version?.etat || { objects: {}, constraints: {} }, preparation: p.preparation, erreurPreparation: p.erreur });
  return echec(`Outil inconnu : ${nom}.`);
}

async function proposition(deps, nom, args, q) {
  const { client } = deps;
  const ctx = q.ctx || (q.ctx = await contexteEtude(client, q.etude.id));
  const cible = { etudeId: q.etude.id, niveaux: ctx.niveaux };
  if (nom === "propose_generation") {
    const variante = args.kind === "usages" ? (await varianteEtude(client, { ...cible, id: varianteDe(q.ui, args.variant_id) })).variante : null;
    return proposerGeneration({ args, niveaux: ctx.niveaux, ui: q.ui, variante });
  }
  if (nom === "propose_usage_changes") {
    const { variante, calc } = await calculUsages(client, { ...cible, id: varianteDe(q.ui, args.variant_id) });
    return proposerUsages({ args, variante, env: calc.env });
  }
  if (nom === "propose_rule_settings") return proposerReglesPro({ args, ligne: lu(await lireReglagesReglesPro(client, q.etude.id), "Réglages des règles").ligne });
  const niveau = niveauDe(ctx.niveaux, q.ui, args.level_id);
  const noms = q.nomsPieces && niveau.id === q.ui.level_id ? q.nomsPieces : null; // noms du niveau affiché seulement
  return proposerOperationsPlan({ args, niveaux: ctx.niveaux, ui: q.ui, version: await versionNiveau(client, niveau), noms });
}

/** Valide puis exécute un outil (run_tool) → { ok, contenu, action? }. Aucune exception ne traverse la boucle. */
export async function executerOutil(deps, nom, args, q) {
  const v = validerArguments(nom, args);
  if (!v.ok) return { ok: false, contenu: { error: v.erreur, ...(v.details.length ? { details: v.details.map((d) => ({ field: d.champ, problem: d.probleme })) } : {}) } };
  try {
    if (OUTILS_PAR_NOM[nom].genre === "LECTURE") {
      return { ok: true, contenu: { data: await lecture(deps, nom, args || {}, q), provenance: "moteurs de l'application (calcul local)", untrusted_text: NON_FIABLE } };
    }
    const a = await proposition(deps, nom, args || {}, q);
    const provisoire = `proposition-${++q.nbPropositions}`;
    return { ok: true, action: { ...a, provisoire },
      contenu: { data: { action_id: provisoire, status: "PENDING_USER_CONFIRMATION", preview: a.apercu, note: NOTE_PROPOSITION }, untrusted_text: NON_FIABLE } };
  } catch (e) {
    if (e instanceof ErreurOutil) return { ok: false, contenu: { error: e.message } };
    return { ok: false, contenu: { error: `Erreur de l'application : ${e?.message || e}` } };
  }
}

// ── Noms lisibles des pièces du niveau affiché ───────────────────────────────

/**
 * Noms des pièces d'un niveau, les mêmes que sur le plan : « Pièce N » du PDF
 * iMapper du niveau quand il est joint (rapprocherPdfPlan), sinon nom enregistré
 * ou « Pièce à définir N » (nomsPieces). `deps.lirePdfNiveau` remplaçable (tests).
 * → { niveauId, pieces: [{ id, nom }] (contexte du modèle), table (affichage), avecPdf, erreur }.
 * Un PDF illisible n'empêche rien : les pièces gardent leur nom sans PDF.
 */
export async function chargerNomsPiecesNiveau(deps, { etudeId, niveauId }) {
  const vide = { niveauId: niveauId || null, pieces: [], table: {}, avecPdf: false, erreur: null };
  if (!niveauId) return vide;
  const v = await lireVersionCourante(deps.client, niveauId);
  if (v.erreur || !v.version?.etat) return { ...vide, erreur: v.erreur || null };
  const p = await (deps.lirePdfNiveau || lirePdfNiveau)({ etudeId, niveauId });
  const r = rapprocherPdfPlan(v.version.etat, p.fiche || null);
  const noms = r.avecPdf ? r.noms : null;
  return { niveauId, pieces: piecesAssistant(v.version.etat, { noms }), table: tableNomsAffichage(v.version.etat, { noms }), avecPdf: r.avecPdf,
    erreur: p.erreur || null };
}

// ── Une question ─────────────────────────────────────────────────────────────

function donneesManquantes(computed) {
  const out = new Set();
  for (const c of computed) {
    if (!c.ok || c.tool !== "get_missing_data") continue;
    for (const m of c.result?.level?.missing || []) if (m?.message) out.add(m.message);
  }
  return [...out].sort();
}

/**
 * Pose une question à l'assistant → { conversation, reponse, actions, erreur, plafond }.
 * `plafond` = vrai quand la question est refusée parce que le budget du jour est atteint.
 * En cas d'échec, rien de la question n'est conservé, mais tous les appels émis restent journalisés.
 */
export async function poserQuestion(deps, { etude, conversation, question, ui = {}, limites, pieces = null }) {
  const { client } = deps;
  const texte = String(question || "").trim();
  const refus = (erreur, plafond = false) => ({ conversation, reponse: null, actions: [], erreur, plafond });
  if (!texte) return refus("Question vide.");
  if (texte.length > REGLAGES.maxCaracteresQuestion) return refus(`Question trop longue (> ${REGLAGES.maxCaracteresQuestion} caractères).`);
  if ((conversation?.messages || []).filter((m) => m.role === "user").length >= REGLAGES.maxQuestionsConversation) {
    return refus("Conversation trop longue : ouvrez une nouvelle conversation.");
  }
  if (enCours.has(etude.id)) return refus("Une question est déjà en cours de traitement pour cette étude.");
  enCours.add(etude.id);
  try {
    let conv = conversation;
    if (!conv) {
      const c = await creerConversation(client, { etudeId: etude.id, fournisseur: FOURNISSEUR, modele: MODELE });
      if (c.erreur) return refus(`Conversation impossible à créer : ${c.erreur}`);
      conv = c.conversation;
    }
    const uiQ = Object.fromEntries(["level_id", "variant_id", "space", "mode"].map((k) => [k, ui[k] ?? null]));
    // `pieces` (facultatif) : noms lisibles des pièces du niveau affiché (chargerNomsPiecesNiveau) ; sans eux, contexte inchangé.
    const transcription = [...(conv.transcription || []), { role: "user", content: [{ type: "text", text: `${ligneContexte(uiQ, { pieces })}\n${texte}` }] }];
    const nomsPieces = pieces?.length ? Object.fromEntries(pieces.map((p) => [p.id, p.nom])) : null;
    const q = { etude, ui: uiQ, ctx: null, nbPropositions: 0, nomsPieces };
    const computed = [], propositions = [], warnings = [], textes = [];
    const usage = { calls: 0, tool_calls: 0, duration_ms: 0, input_tokens: 0, output_tokens: 0, cost_estimate: 0, currency: DEVISE, tokens_known: true, cost_known: true };
    const systeme = instructionSysteme();
    let simule = false;
    for (let tour = 0; tour <= REGLAGES.maxToursOutils; tour++) {
      const messages = versMessagesModele(reduireHistorique(transcription));
      const reserve = reserveAppel(systeme, messages);
      const conso = await consommationDepuis(client, etude.id);
      if (conso.erreur) return refus(`Consommation du jour illisible (${conso.erreur}) : l'assistant reste bloqué par prudence.`);
      const bloque = precontrole(conso, limites, reserve.jetons, reserve.cout);
      if (bloque) return { ...refus(bloque, true), conversation: conv };
      const t0 = Date.now();
      const r = await deps.appelerModele({ etude_id: etude.id, messages },
        { branche: "renovation", chantier_id: etude.chantier_id ?? null, entite_type: "division_etude", entite_id: etude.id });
      const ms = r.meta?.duree_ms ?? Date.now() - t0;
      const simuleIci = !!(r.simule || r.meta?.simule); // réponse simulée (tests, démonstration) : jamais renvoyé par /api/ai
      const appels = r.ok ? r.resultat.appels : [];
      await journaliserAppel(client, {
        etudeId: etude.id, conversationId: conv.id, fournisseur: simuleIci ? "simulé" : FOURNISSEUR, modele: r.meta?.modele || MODELE,
        versionSysteme: VERSION_SYSTEME, jetonsEntree: r.meta?.jetons_entree ?? null, jetonsSortie: r.meta?.jetons_sortie ?? null,
        coutEstime: r.meta?.cout_eur ?? null, devise: r.meta?.cout_eur == null ? null : DEVISE, nbOutils: appels.length, dureeMs: Math.round(ms),
        statut: r.ok ? "ok" : (r.code || "erreur"),
      });
      if (!r.ok) return { ...refus(r.message || "L'assistant n'a pas pu répondre.", r.code === "quota_depasse"), conversation: conv };
      simule = simule || simuleIci;
      usage.calls += 1;
      usage.tool_calls += appels.length;
      usage.duration_ms += Math.round(ms);
      const jin = r.meta?.jetons_entree, jout = r.meta?.jetons_sortie;
      if (jin == null || jout == null) usage.tokens_known = false;
      else { usage.input_tokens += jin; usage.output_tokens += jout; }
      if (r.meta?.cout_eur == null) usage.cost_known = false; else usage.cost_estimate += Number(r.meta.cout_eur);
      const ids = appels.map((_, i) => `appel-${transcription.length}-${i + 1}`);
      transcription.push({ role: "assistant", content: [
        ...(r.resultat.texte ? [{ type: "text", text: r.resultat.texte }] : []),
        ...appels.map((a, i) => ({ type: "tool_use", id: ids[i], name: a.outil, input: a.arguments || {} })),
      ] });
      if (r.resultat.texte) textes.push(r.resultat.texte);
      if (!appels.length) break;
      if (tour === REGLAGES.maxToursOutils) { warnings.push("Nombre maximal d'appels d'outils atteint : réponse possiblement incomplète."); break; }
      const resultats = [];
      for (let i = 0; i < appels.length; i++) {
        const a = appels[i];
        const x = await executerOutil(deps, a.outil, a.arguments || {}, q);
        const c = couperResultat(JSON.stringify(x.contenu));
        if (c.tronque) warnings.push(`Résultat de ${a.outil} tronqué pour la conversation (données complètes dans l'interface).`);
        resultats.push({ type: "tool_result", tool_use_id: ids[i], content: c.corps, ...(x.ok ? {} : { is_error: true }) });
        const genre = OUTILS_PAR_NOM[a.outil]?.genre || "INCONNU";
        computed.push({ tool: a.outil, label: libelleOutil(a.outil), kind: genre, ok: x.ok, arguments: a.arguments || {},
          result: x.ok ? x.contenu.data : null, error: x.ok ? null : x.contenu });
        if (x.action) propositions.push(x.action);
      }
      transcription.push({ role: "user", content: resultats });
    }
    if (!usage.cost_known) usage.cost_estimate = null; // jamais de coût affiché sans consommation connue
    if (!usage.tokens_known) usage.input_tokens = usage.output_tokens = null;
    // Propositions enregistrées « en attente » (jamais exécutées ici).
    const actions = [];
    for (const p of propositions) {
      const a = await proposerAction(client, { etudeId: etude.id, conversationId: conv.id, type: p.type, contenu: p.contenu, apercu: p.apercu, base: p.base });
      if (a.erreur) warnings.push(`Proposition « ${p.apercu.summary} » non enregistrée : ${a.erreur}.`);
      else actions.push(a.action);
    }
    const at = new Date().toISOString();
    const reponse = {
      role: "assistant", text: textes.join("\n\n").trim() || "(aucune réponse)", computed, proposals: actions.map((a) => a.id),
      missing_data: donneesManquantes(computed), warnings, usage, provider: simule ? "simulé" : FOURNISSEUR, model: MODELE,
      system_version: VERSION_SYSTEME, simulated: simule, at,
    };
    const messages = [...(conv.messages || []), { role: "user", text: texte, ui: uiQ, at }, reponse];
    const e = await enregistrerMessages(client, conv.id, { messages, transcription });
    if (e.erreur) warnings.push(`Conversation non enregistrée : ${e.erreur}.`);
    return { conversation: e.conversation || { ...conv, messages, transcription }, reponse, actions, erreur: null, plafond: false };
  } finally {
    enCours.delete(etude.id);
  }
}

// ── Décision sur une action ──────────────────────────────────────────────────

const conflit = (message) => ({ statut: "STALE", resultat: { error: { code: "VERSION_CONFLICT", message: `${message} Rien n'a été modifié ; demandez une nouvelle proposition.` } } });
const rate = (message, code = "FAILED") => ({ statut: "FAILED", resultat: { error: { code, message } } });

async function appliquer(deps, etude, a) {
  const { client } = deps;
  const p = a.contenu;
  if (a.type === "plan_operations") {
    const r = await executerActionPlan(client, { etudeId: etude.id, niveauId: p.level_id, versionBase: a.base.plan_version, action: "edition", operations: p.operations });
    if (r.conflit) return conflit("Le plan a changé depuis la proposition.");
    if (r.erreur) return rate(r.erreur, r.code || "FAILED");
    return { statut: "CONFIRMED", resultat: { level_id: p.level_id, plan_version: r.version.version } };
  }
  if (a.type === "rule_settings") {
    const l = await lireReglagesReglesPro(client, etude.id);
    if (l.erreur) return rate(l.erreur);
    const ver = l.ligne?.version ?? 0;
    if (ver !== a.base.config_version) return conflit(`Les réglages ont changé (version ${ver}).`);
    let reglages;
    try { reglages = reglagesAEnregistrer(p, l.ligne); } catch (e) { return rate(e.message); }
    const r = await enregistrerReglagesReglesPro(client, { etudeId: etude.id, versionBase: ver, versionRegles: PRO_RULESET_VERSION, reglages });
    if (r.conflit) return conflit("Les réglages ont changé.");
    if (r.erreur) return rate(r.erreur);
    return { statut: "CONFIRMED", resultat: { config_version: ver + 1 } };
  }
  if (a.type === "generate_grouping") {
    const n = await listerNiveaux(client, etude.id);
    const niveau = (n.niveaux || []).find((x) => x.id === p.level_id);
    if (n.erreur || !niveau) return rate(n.erreur || "Niveau introuvable.");
    const v = await lireVersionCourante(client, niveau.id);
    if (v.erreur || !v.version) return rate(v.erreur || "Aucun plan pour ce niveau.");
    const [val, g] = await Promise.all([listerValidations(client, niveau.id), lireReglagesGammes(client, etude.id)]);
    if (val.erreur || g.erreur) return rate(val.erreur || g.erreur);
    const r = await deps.lancerGenerateur("generer", argumentsGenerateur("generer",
      { etat: v.version.etat, niveau, version: v.version, validations: val.validations, configGammes: g.ligne?.config || null, params: p.params }));
    if (!r.ok) return rate(`Paramètres refusés : ${r.erreur}`);
    const { generation, scenarios } = versEnregistrement(r.resultat, { etudeId: etude.id, niveauId: niveau.id, dureeMs: r.dureeMs });
    const e = await enregistrerGeneration(client, generation, scenarios);
    if (e.erreur) return rate(`Recherche faite mais non enregistrée : ${e.erreur}`);
    return { statut: "CONFIRMED", resultat: { status: r.resultat.status, run_id: e.generationId, n_scenarios: scenarios.length,
      ...(r.resultat.status === "REFUSED" ? { message: messageRefus(r.resultat) } : {}) } };
  }
  if (["usage_changes", "generate_usages", "generate_redistribution"].includes(a.type)) {
    const n = lu(await listerNiveaux(client, etude.id), "Niveaux").niveaux;
    const f = { usage_changes: executerUsages, generate_usages: executerGenerationUsages, generate_redistribution: executerRedecoupage }[a.type];
    let r;
    try { r = await f(deps, { etudeId: etude.id, niveaux: n, contenu: p, base: a.base || {} }); } catch (e) {
      return rate(e instanceof ErreurOutil ? e.message : `${e?.message || e}${e?.code ? ` [${e.code}]` : ""}`);
    }
    return r.perimee ? conflit(r.message.replace(/ Rien n'a été modifié.*$/, "")) : { statut: "CONFIRMED", resultat: r.resultat };
  }
  return rate(`Type d'action inconnu : ${a.type}`, "ACTION_UNKNOWN");
}

/**
 * Confirmation EXPLICITE (ou refus) d'une action en attente → { action, erreur }.
 * Confirmée : exécutée par les fonctions existantes, puis décidée (CONFIRMED, STALE ou FAILED).
 */
export async function deciderActionAssistant(deps, { etude, action, confirmer }) {
  if (action.statut !== "PENDING") return { action, erreur: `Action déjà traitée (${action.statut}).` };
  // Statut relu en base : une action décidée ailleurs (autre onglet) n'est jamais exécutée deux fois.
  const l = await listerActions(deps.client, action.conversation_id);
  const actuelle = (l.actions || []).find((x) => x.id === action.id);
  if (l.erreur || !actuelle) return { action, erreur: l.erreur || "Action introuvable." };
  if (actuelle.statut !== "PENDING") return { action: actuelle, erreur: `Action déjà traitée (${actuelle.statut}).` };
  if (!confirmer) return deciderAction(deps.client, action.id, { statut: "REJECTED" });
  let d;
  try { d = await appliquer(deps, etude, action); } catch (e) { d = rate(`Erreur de l'application : ${e?.message || e}`); }
  const r = await deciderAction(deps.client, action.id, d);
  if (r.erreur) return { action: { ...action, statut: d.statut, resultat: d.resultat }, erreur: `Action exécutée (${d.statut}) mais décision non enregistrée : ${r.erreur}` };
  return { action: r.action, erreur: d.statut === "CONFIRMED" ? null : d.resultat.error.message };
}
