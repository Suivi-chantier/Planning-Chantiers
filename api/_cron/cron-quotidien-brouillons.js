// api/_cron/cron-quotidien-brouillons.js — Quotidien immobilier, tâche 16 du projet portail-client-invest : brouillons
// d'articles rédigés par l'IA du lundi au vendredi, prêts à 7 h (heure de Paris), puis e-mail du matin à la SEULE
// adresse Profero de Matthieu.
//
//   ?job=quotidien_brouillons                    créneau pg_cron « quotidien_brouillons » (6 h 45 Paris,
//                                                20261214180000_quotidien_brouillons.sql) ; n'agit qu'à 6 h, heure de Paris
//   ?job=quotidien_brouillons&declencheur=manuel essai à la main, à toute heure d'un jour ouvré (même traitement, noté
//                                                « manuel ») ; les sujets déjà rédigés pour l'édition ne sont pas refaits
//   …&force=1                                    autorise un passage le samedi ou le dimanche
//
// Ce fichier lit, appelle le modèle, écrit et envoie ; le choix de la matière (officielles + indicateurs INSEE,
// JAMAIS la presse ni les taux de référence), le prompt, le contrôle de la réponse, la mise en forme et le verrou du
// destinataire sont dans le module pur src/Invest/quotidien/quotidienBrouillons.mjs.
//
// Appel IA : MÊME mécanisme que la route /api/ai — SDK @anthropic-ai/sdk, clé ANTHROPIC_API_KEY (variable Vercel déjà
// en place, aucune nouvelle clé), coupe-circuit et plafond mensuel global de planning_config.ia_config, coût calculé
// par le barème de api/ai.js, chaque appel journalisé dans ia_jobs (tâche « quotidien_brouillons », statut
// « en_attente_validation » : un humain valide). Le passage par /api/ai lui-même n'est pas possible : cette route exige
// le jeton d'un utilisateur connecté, une tâche planifiée n'en a pas. Modèle : celui de la tâche de référence du socle
// IA (api/_ia/taches/ping.js), le plus récent du dépôt.
//
// E-mail : destinataire = verrouDestinataires(DESTINATAIRES_QUOTIDIEN) — l'adresse Profero de Matthieu, rien d'autre ;
// aucune table de clients n'est lue ici. Canal : api/_lib/envoiResend.js (clé RESEND_KEY, déjà en place).
// Contrôle : scripts/verif-quotidien-brouillons.mjs.

const DELAI_MODELE_MS = 40000; // le dispatcher a 60 s en tout : les sujets sont rédigés en parallèle
const MAX_JETONS = 4000;
const TACHE_IA = "quotidien_brouillons";
const EXPEDITEUR_DEFAUT = "Profero Invest <onboarding@resend.dev>";
const COLONNES_ELEMENTS = "id,source_id,cle,titre,lien,resume,date_publication,rubrique,periode,edition";

let _B = null, _Q = null;
const chargerModules = async () => {
  if (!_B) _B = await import("../../src/Invest/quotidien/quotidienBrouillons.mjs");
  if (!_Q) _Q = await import("../../src/Invest/quotidien/quotidienCollecte.mjs");
  return { B: _B, Q: _Q };
};
const motifCourt = (e) => String(e?.message || e || "erreur inconnue").replace(/sk-ant-[\w-]+/g, "***").slice(0, 300);

/** Outils réels : modèle Anthropic, barème et quotas de api/ai.js, envoi Resend. Remplacés par des simulations dans les tests. */
function outilsReels(env) {
  const ai = require("../ai.js");
  const { envoyerResend } = require("../_lib/envoiResend");
  return {
    env,
    modele: require("../_ia/taches/ping").modele,
    creerModele: () => { const Anthropic = require("@anthropic-ai/sdk"); return new Anthropic(); },
    ia: { chargerConfigIA: ai.chargerConfigIA, statsJobs: ai.statsJobs, calculerCout: ai.calculerCout },
    envoyer: (message, idempotence) => envoyerResend({ cle: env.RESEND_KEY || "", fetch, message, idempotence }),
  };
}

/** Pourquoi l'IA ne doit pas être appelée (clé absente, coupe-circuit, plafond mensuel) ; null si elle peut l'être. */
async function coupureIa(supabase, outils) {
  if (!outils.env.ANTHROPIC_API_KEY) return "clé du service IA absente côté serveur";
  try {
    const cfg = await outils.ia.chargerConfigIA(supabase);
    if (cfg.active === false) return "fonctions IA coupées par l'administrateur (coupe-circuit)";
    if (cfg.plafond_eur_global_mois) {
      const debut = `${outils.edition.slice(0, 7)}-01T00:00:00Z`;
      const { cout } = await outils.ia.statsJobs(supabase, debut, null);
      if (cout >= cfg.plafond_eur_global_mois) return `plafond mensuel IA de ${cfg.plafond_eur_global_mois} € atteint`;
    }
  } catch (e) {
    return `contrôle des quotas IA impossible (${motifCourt(e)})`; // fail-closed, comme /api/ai
  }
  return null;
}

/** Rédige UN sujet. Ne lève jamais : { sujet, ok, ligne?, motif?, job }. */
async function redigerSujet(sujet, outils, anthropic) {
  const { B, edition, modele } = outils;
  const t0 = Date.now();
  const job = { tache: TACHE_IA, utilisateur_id: null, utilisateur_email: null, role: "serveur", branche: "invest",
    entite_type: "quotidien_sujet", entite_id: `${edition}:${sujet.sujet}`, modele, statut: "echec",
    entree: { edition, sujet: sujet.sujet, element_ids: sujet.elements.map((e) => e.id).filter(Boolean) } };
  try {
    const prompt = B.construirePrompt(sujet, { edition });
    const rep = await anthropic.messages.create(
      { model: modele, max_tokens: MAX_JETONS, system: prompt.system, messages: prompt.messages, output_config: { effort: "low" } },
      { timeout: DELAI_MODELE_MS, maxRetries: 0 });
    job.tokens_entree = rep?.usage?.input_tokens ?? null;
    job.tokens_sortie = rep?.usage?.output_tokens ?? null;
    job.cout_eur = outils.ia.calculerCout(modele, job.tokens_entree, job.tokens_sortie);
    if (rep?.stop_reason === "refusal") throw new Error("le modèle a refusé de rédiger ce sujet");
    if (rep?.stop_reason === "max_tokens") throw new Error("réponse tronquée");
    const texte = (rep?.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    const sortie = B.lireSortieModele(texte);
    job.sortie_brute = sortie || { texte: texte.slice(0, 2000) };
    const v = B.verifierBrouillon(sortie, sujet);
    if (!v.ok) throw new Error(`brouillon rejeté par le contrôle : ${v.erreurs.join(" ; ")}`);
    job.statut = "en_attente_validation";
    return { sujet: sujet.sujet, ok: true, ligne: B.articlePourBase(sortie, sujet, { edition, redactionId: outils.redactionId, alertes: v.alertes }), job };
  } catch (e) {
    const motif = e?.name === "APIConnectionTimeoutError" ? `pas de réponse du modèle en ${DELAI_MODELE_MS / 1000} s` : motifCourt(e);
    job.erreur_code = "quotidien_brouillon"; job.erreur_message = motif;
    return { sujet: sujet.sujet, ok: false, motif, job };
  } finally {
    job.duree_ms = Date.now() - t0;
  }
}

/** État de la collecte du jour, pour l'e-mail : terminée / absente / en cours / illisible, et sources de matière non lues. */
async function etatCollecte(supabase, B, edition) {
  try {
    const { data: p, error } = await supabase.from("invest_quotidien_passages").select("id,statut").eq("edition", edition)
      .order("debut_le", { ascending: false }).limit(1);
    if (error) return { etat: "illisible", non_lues: [] };
    if (!p || !p.length) return { etat: "absente", non_lues: [] };
    if (p[0].statut === "en_cours") return { etat: "en_cours", non_lues: [] };
    const { data: c, error: e2 } = await supabase.from("invest_quotidien_collectes").select("source_id,statut").eq("passage_id", p[0].id);
    if (e2) return { etat: "illisible", non_lues: [] };
    return { etat: "terminee", non_lues: B.sourcesMatiereNonLues(c || []) };
  } catch { return { etat: "illisible", non_lues: [] }; }
}

/** Un passage complet. `supabase` = client service_role. Renvoie le résumé (aussi écrit dans invest_quotidien_redactions). */
async function passageBrouillons(supabase, outils) {
  const { B, Q, edition, declencheur = "planifie" } = outils;
  const { data: red, error: e0 } = await supabase.from("invest_quotidien_redactions").insert({ edition, declencheur }).select("id").single();
  if (e0 || !red) throw new Error(`passage de rédaction non enregistré : ${e0?.message || "réponse vide"}`);
  const o = { ...outils, redactionId: red.id };
  const resume = { sujets: {}, rediges: 0, echecs: 0 };
  let articles = [], echecs = [], coupure = null, matiere = { sujets: [], ecartes: {}, deja_rediges: [], non_repris: 0 };

  const [els, prec, collecte] = await Promise.all([
    supabase.from("invest_quotidien_elements").select(COLONNES_ELEMENTS).eq("edition", edition).limit(500),
    supabase.from("invest_quotidien_articles").select("edition,sujet,element_ids").gte("edition", Q.ajouterJours(edition, -14)).limit(500),
    etatCollecte(supabase, B, edition),
  ]);
  if (els.error || prec.error) {
    coupure = `lecture des éléments collectés impossible (${motifCourt(els.error || prec.error)})`;
  } else {
    matiere = B.choisirMatiere({
      elements: els.data || [], edition,
      dejaUtilises: (prec.data || []).flatMap((a) => a.element_ids || []),
      sujetsExistants: (prec.data || []).filter((a) => a.edition === edition).map((a) => a.sujet),
    });
    if (matiere.sujets.length) coupure = await coupureIa(supabase, o);
  }

  if (!coupure && matiere.sujets.length) {
    const anthropic = o.creerModele();
    const res = await Promise.all(matiere.sujets.map((s) => redigerSujet(s, o, anthropic)));
    await supabase.from("ia_jobs").insert(res.map((r) => r.job)).then(({ error }) => { if (error) console.error("quotidien_brouillons ia_jobs :", error.message); }, () => {});
    const lignes = res.filter((r) => r.ok).map((r) => r.ligne);
    echecs = res.filter((r) => !r.ok).map((r) => ({ sujet: r.sujet, motif: r.motif }));
    if (lignes.length) {
      const { data, error } = await supabase.from("invest_quotidien_articles").upsert(lignes, { onConflict: "edition,sujet", ignoreDuplicates: true }).select("*");
      if (error) echecs.push(...lignes.map((l) => ({ sujet: l.sujet, motif: `brouillon rédigé mais non enregistré : ${motifCourt(error)}` })));
      else articles = data || [];
    }
  }
  for (const a of articles) resume.sujets[a.sujet] = "redige";
  for (const e of echecs) resume.sujets[e.sujet] = `echec : ${e.motif}`;
  resume.rediges = articles.length; resume.echecs = echecs.length;
  resume.deja_rediges = matiere.deja_rediges; resume.non_repris = matiere.non_repris; resume.ecartes = matiere.ecartes;
  resume.collecte = collecte; if (coupure) resume.coupure = coupure;

  // E-mail du matin : TOUJOURS et SEULEMENT à l'adresse Profero de Matthieu.
  const email = B.construireEmailQuotidien({ edition, articles, echecs, matiere, collecte, coupure });
  let emailStatut = "non_envoye", emailMotif = null;
  try {
    const to = B.verrouDestinataires(email.to);
    const r = await o.envoyer({ from: o.env.RESEND_FROM || EXPEDITEUR_DEFAUT, to, subject: email.subject, html: email.html, text: email.text }, `quotidien-brouillons-${red.id}`);
    if (r && r.ok) emailStatut = "envoye";
    else { emailStatut = "echec"; emailMotif = r?.code === "cle" ? "clé d'envoi d'e-mails absente" : `envoi refusé (${r?.code || "inconnu"}${r?.statut ? ` ${r.statut}` : ""})`; }
  } catch (e) { emailStatut = "echec"; emailMotif = motifCourt(e); }
  resume.email = emailStatut === "envoye" ? `envoyé à ${B.ADRESSE_MATTHIEU}` : `${emailStatut} : ${emailMotif}`;

  const { error: e3 } = await supabase.from("invest_quotidien_redactions")
    .update({ statut: "termine", fin_le: new Date().toISOString(), resume, email_statut: emailStatut, email_motif: emailMotif }).eq("id", red.id);
  if (e3) throw new Error(`passage de rédaction non clôturé : ${e3.message}`);
  return { redaction_id: red.id, edition, ...resume };
}

async function runQuotidienBrouillons(req, supabase, t) {
  const { B, Q } = await chargerModules();
  const edition = Q.jourParis(new Date());
  const declencheur = String(req?.query?.declencheur || "") === "manuel" ? "manuel" : "planifie";
  const force = String(req?.query?.force || "") === "1";
  if (!Q.estJourOuvre(edition) && !force) {
    return { skipped: "week_end", edition, hint: "Pas de brouillons le samedi ni le dimanche (le récapitulatif du week-end part le lundi). ?force=1 pour forcer." };
  }
  // Garde du créneau planifié : n'agit qu'à 6 h, heure de Paris (pg_cron appelle aux deux heures UTC été / hiver).
  if (declencheur === "planifie" && t && Number.isInteger(t.hour) && t.hour !== 6) {
    return { skipped: "hors_heure", edition, heure_paris: t.hour, hint: "Créneau planifié : 6 h 45 heure de Paris. &declencheur=manuel pour un essai à la main." };
  }
  return passageBrouillons(supabase, { B, Q, edition, declencheur, ...outilsReels(process.env) });
}

module.exports = { runQuotidienBrouillons, passageBrouillons, redigerSujet, coupureIa, etatCollecte };
