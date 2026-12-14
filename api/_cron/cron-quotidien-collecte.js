// api/_cron/cron-quotidien-collecte.js — Quotidien immobilier, tâche 15 du projet portail-client-invest : collecte des
// sources officielles du lundi au vendredi à 6 h 15 (heure de Paris), avant les brouillons de 7 h (tâche 16).
//
//   ?job=quotidien_collecte                  créneau pg_cron « quotidien_collecte » (20261211130000_quotidien_collecte.sql)
//   ?job=quotidien_collecte&declencheur=manuel   relance à la main (même traitement, noté « manuel »)
//   …&force=1                                autorise un passage le samedi ou le dimanche (sinon : rien, le week-end
//                                            est repris par le passage du lundi)
//
// Ce fichier télécharge et écrit ; la lecture des réponses, la normalisation et le catalogue des sources sont dans le
// module pur src/Invest/quotidien/quotidienCollecte.mjs. Chaque passage écrit, pour CHAQUE source, une ligne :
// reussie (n nouveaux, éventuellement 0 = « source lue, rien de nouveau »), echec (motif) ou non_configuree (clé
// absente). Une source en échec n'arrête pas les autres. Aucune clé n'est écrite dans un motif.
//
// Clés (variables d'environnement Vercel, toutes facultatives — absentes = source « non configurée ») :
//   PISTE_CLIENT_ID, PISTE_CLIENT_SECRET  Légifrance et Judilibre (application PISTE)
// La Banque de France (taux des crédits immobiliers) est lue sans clé sur le portail de données de la BCE.
//
// Presse et indicateurs INSEE (décision de Matthieu du 14/12/2026) : mêmes règles (une ligne par source). Après la
// lecture, les doublons de presse ENTRE sources (même article dans deux journaux ou déjà
// enregistré par une autre source cette semaine) sont retirés (Q.dedoublonnerPresse) et comptés « doublons ».
// Visuel et nom du journal : colonnes image_url et journal de la migration 20261214130000_quotidien_visuels.sql. Tant
// qu'elle n'est pas appliquée, le job le détecte au début du passage (lecture de ces deux colonnes refusée) et
// enregistre les éléments SANS ces deux champs (titre et lien seulement) ; le résumé du passage le dit (« visuels »).
//
// Période (correction du 14/12/2026) : « week_end » SEULEMENT pour un élément publié un samedi ou un dimanche (date de
// publication, jour de Paris), quel que soit le jour du passage ; sans date (taux, INSEE) = « jour ». Le job la
// recalcule par Q.periodeElement juste avant l'écriture : aucune autre règle ne peut s'y glisser. Le passage du lundi
// ne classe donc plus « week_end » les textes publiés du lundi au vendredi précédents.

const DELAI_MS = 20000;
// Sources paginées (Légifrance, Judilibre) : on lit les pages suivantes tant qu'il en reste, dans la limite de
// source.pagination.pagesMax et de ce budget de temps (le dispatcher a 60 s en tout). Au-delà, les textes non lus
// sont comptés et affichés « ATTENTION : n textes non lus » au panneau des administrateurs.
const BUDGET_PAGINATION_MS = 30000;
const TAILLE_MAX = 4000000;
const ENTETES = { "User-Agent": "ProferoQuotidien/1.0 (collecte de sources publiques officielles)", Accept: "*/*" };

let _module = null;
const chargerModule = async () => _module || (_module = await import("../../src/Invest/quotidien/quotidienCollecte.mjs"));

/** Téléchargement HTTP borné (délai, taille). Lève une erreur au motif lisible. */
async function telechargerHttp(url, { methode = "GET", entetes = {}, corps } = {}) {
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), DELAI_MS);
  try {
    const rep = await fetch(url, { method: methode, headers: { ...ENTETES, ...entetes }, body: corps, signal: ctrl.signal, redirect: "follow" });
    const texte = await rep.text();
    if (!rep.ok) throw new Error(`la source a répondu HTTP ${rep.status}`);
    if (texte.length > TAILLE_MAX) throw new Error(`réponse trop volumineuse (${texte.length} caractères)`);
    return texte;
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error(`pas de réponse en ${DELAI_MS / 1000} s`);
    if (e && e.name === "TypeError") throw new Error(`source injoignable (${e.cause?.code || e.message})`);
    throw e;
  } finally {
    clearTimeout(minuteur);
  }
}

/** Jeton PISTE (OAuth, client_credentials), demandé une fois par passage. */
async function jetonPiste(env, telecharger) {
  const corps = new URLSearchParams({ grant_type: "client_credentials", client_id: env.PISTE_CLIENT_ID, client_secret: env.PISTE_CLIENT_SECRET, scope: "openid" }).toString();
  const texte = await telecharger("https://oauth.piste.gouv.fr/api/oauth/token", { methode: "POST", entetes: { "Content-Type": "application/x-www-form-urlencoded" }, corps });
  let j = null;
  try { j = JSON.parse(texte); } catch { /* corps non JSON */ }
  if (!j || !j.access_token) throw new Error("PISTE : jeton d'accès refusé ou illisible");
  return j.access_token;
}

/**
 * Collecte UNE source. Ne lève jamais : renvoie { source_id, statut, compte, elements, motif, duree_ms }.
 * `outils` = { Q (module pur), env, edition, telecharger, piste (cache du jeton), horloge }.
 */
async function collecterSource(source, outils) {
  const { Q, env, edition, telecharger, piste } = outils;
  const horloge = outils.horloge || (() => Date.now());
  const t0 = horloge();
  const vide = { lus: 0, retenus: 0, anciens: 0, hors_sujet: 0, illisibles: 0 };
  const conf = Q.etatConfiguration(source, env);
  if (!conf.configuree) return { source_id: source.id, statut: "non_configuree", compte: vide, elements: [], motif: conf.motif, duree_ms: 0 };
  const secrets = (source.cles || []).map((k) => env[k]);
  try {
    const rq = Q.requeteSource(source, { edition });
    const entetes = {};
    if (rq.auth === "piste") {
      if (!piste.jeton) piste.jeton = jetonPiste(env, telecharger);
      entetes.Authorization = `Bearer ${await piste.jeton}`;
    }
    if (rq.corps) entetes["Content-Type"] = "application/json";
    if (rq.auth) entetes.Accept = "application/json";
    const pag = source.pagination || null;
    const parseur = Q.PARSEURS[source.format];
    if (!pag || !parseur) {
      const texte = await telecharger(rq.url, { methode: rq.methode, entetes, corps: rq.corps ? JSON.stringify(rq.corps) : undefined });
      const { elements, compte } = Q.lireSource(source, texte, { edition });
      return { source_id: source.id, statut: "reussie", compte, elements, motif: null, duree_ms: horloge() - t0 };
    }
    // Pagination : une page en échec (même après la première) = source en ÉCHEC avec motif ; le passage suivant
    // reprend tout (les doublons ne sont jamais réenregistrés).
    const items = [];
    let total = null, page = 1, derniereComplete = false, arret = false;
    for (;;) {
      const r = page === 1 ? rq : Q.requeteSource(source, { edition, page });
      let texte;
      try { texte = await telecharger(r.url, { methode: r.methode, entetes, corps: r.corps ? JSON.stringify(r.corps) : undefined }); }
      catch (e) { throw page === 1 ? e : new Error(`page ${page} : ${e?.message || e}`); }
      const lus = parseur(texte);
      items.push(...lus);
      if (page === 1) total = Q.totalAnnonce(source, texte);
      derniereComplete = lus.length >= pag.taille;
      if (!derniereComplete || (total !== null && items.length >= total)) break;
      if (page >= pag.pagesMax || horloge() - t0 > BUDGET_PAGINATION_MS) { arret = true; break; }
      page++;
    }
    const { elements, compte } = Q.normaliserElements(source, items, { edition });
    const bilan = Q.bilanPagination({ recus: items.length, total, derniereComplete, arret });
    return { source_id: source.id, statut: "reussie", compte: { ...compte, pages: page, ...bilan }, elements, motif: null, duree_ms: horloge() - t0 };
  } catch (e) {
    return { source_id: source.id, statut: "echec", compte: vide, elements: [], motif: Q.motifEchec(e, secrets), duree_ms: horloge() - t0 };
  }
}

/** Les colonnes image_url et journal existent-elles ? (migration 20261214130000 appliquée). Toute erreur = non. */
async function colonnesVisuels(supabase) {
  try {
    const { error } = await supabase.from("invest_quotidien_elements").select("image_url,journal").limit(1);
    return !error;
  } catch { return false; }
}

/** Titres et liens de presse déjà enregistrés cette semaine (pour les doublons entre sources). Erreur = aucun. */
async function lirePresseConnue(supabase, Q, edition) {
  const ids = Q.SOURCES_QUOTIDIEN.filter(Q.estPresse).map((s) => s.id);
  if (!ids.length) return [];
  try {
    const { data, error } = await supabase.from("invest_quotidien_elements").select("source_id,titre,lien")
      .in("source_id", ids).gte("edition", Q.ajouterJours(edition, -Q.FENETRE_JOURS)).limit(3000);
    return error || !Array.isArray(data) ? [] : data;
  } catch { return []; }
}
const sansVisuels = (el) => { const reste = { ...el }; delete reste.image_url; delete reste.journal; return reste; };

/** Enregistre un passage complet. `supabase` = client service_role. Renvoie le résumé du passage. */
async function passageCollecte(supabase, outils) {
  const { Q, edition, declencheur = "planifie" } = outils;
  const { data: passage, error: e1 } = await supabase.from("invest_quotidien_passages")
    .insert({ edition, declencheur }).select("id").single();
  if (e1 || !passage) throw new Error(`passage non enregistré : ${e1?.message || "réponse vide"}`);
  const piste = {};
  const [lus, connus, visuels] = await Promise.all([
    Promise.all(Q.SOURCES_QUOTIDIEN.map((s) => collecterSource(s, { ...outils, piste }))),
    lirePresseConnue(supabase, Q, edition),
    colonnesVisuels(supabase),
  ]);
  const resultats = Q.dedoublonnerPresse(lus, connus);
  const resume = { reussies: 0, echecs: 0, non_configurees: 0, nouveaux: 0, sources: {},
    visuels: visuels ? "enregistrés" : "non enregistrés : colonnes image_url et journal absentes (migration 20261214130000 non appliquée)" };
  for (const r of resultats) {
    let { statut, motif } = r;
    let nouveaux = 0;
    if (statut === "reussie" && r.elements.length) {
      const lignes = r.elements.map((el) => ({ ...(visuels ? el : sansVisuels(el)), periode: Q.periodeElement(el.date_publication), passage_id: passage.id }));
      const { data, error } = await supabase.from("invest_quotidien_elements")
        .upsert(lignes, { onConflict: "source_id,cle", ignoreDuplicates: true }).select("id");
      if (error) { statut = "echec"; motif = Q.motifEchec(`éléments lus mais non enregistrés : ${error.message}`); }
      else nouveaux = Array.isArray(data) ? data.length : 0;
    }
    const ligne = {
      passage_id: passage.id, source_id: r.source_id, statut, motif: statut === "reussie" ? null : motif,
      nb_lus: r.compte.lus, nb_retenus: statut === "reussie" ? r.compte.retenus : 0, nb_nouveaux: nouveaux,
      details: { anciens: r.compte.anciens, hors_sujet: r.compte.hors_sujet, illisibles: r.compte.illisibles,
        ...(Number.isInteger(r.compte.doublons) ? { doublons: r.compte.doublons } : {}),
        ...(r.compte.pages ? { pages: r.compte.pages, non_lus: r.compte.non_lus, tronque: r.compte.tronque } : {}) }, duree_ms: r.duree_ms,
    };
    const { error: e2 } = await supabase.from("invest_quotidien_collectes").insert(ligne);
    if (e2) console.error(`quotidien_collecte ${r.source_id} : résultat non enregistré`, e2.message);
    resume.sources[r.source_id] = e2 ? `${statut} (non enregistré : ${e2.message})` : statut;
    if (statut === "reussie") resume.reussies++; else if (statut === "echec") resume.echecs++; else resume.non_configurees++;
    resume.nouveaux += nouveaux;
  }
  const { error: e3 } = await supabase.from("invest_quotidien_passages")
    .update({ statut: "termine", fin_le: new Date().toISOString(), resume }).eq("id", passage.id);
  if (e3) throw new Error(`passage non clôturé (il apparaîtra « interrompu ») : ${e3.message}`);
  return { passage_id: passage.id, edition, ...resume };
}

async function runQuotidienCollecte(req, supabase) {
  const Q = await chargerModule();
  const edition = Q.jourParis(new Date());
  const force = String(req?.query?.force || "") === "1";
  if (!Q.estJourOuvre(edition) && !force) {
    return { skipped: "week_end", edition, hint: "Pas de collecte le samedi ni le dimanche : le passage du lundi reprend le week-end. ?force=1 pour forcer." };
  }
  const declencheur = String(req?.query?.declencheur || "") === "manuel" ? "manuel" : "planifie";
  return passageCollecte(supabase, { Q, env: process.env, edition, declencheur, telecharger: telechargerHttp });
}

module.exports = { runQuotidienCollecte, passageCollecte, collecterSource, telechargerHttp, colonnesVisuels };
