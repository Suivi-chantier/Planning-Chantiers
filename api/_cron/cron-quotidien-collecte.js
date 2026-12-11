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
//   WEBSTAT_API_KEY                       Banque de France, Webstat
//   PISTE_CLIENT_ID, PISTE_CLIENT_SECRET  Légifrance et Judilibre (application PISTE)

const DELAI_MS = 20000;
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
    if (rq.auth === "webstat") entetes.Authorization = `Apikey ${env.WEBSTAT_API_KEY}`;
    if (rq.auth === "piste") {
      if (!piste.jeton) piste.jeton = jetonPiste(env, telecharger);
      entetes.Authorization = `Bearer ${await piste.jeton}`;
    }
    let corps;
    if (rq.corps) { entetes["Content-Type"] = "application/json"; corps = JSON.stringify(rq.corps); }
    if (rq.auth) entetes.Accept = "application/json";
    const texte = await telecharger(rq.url, { methode: rq.methode, entetes, corps });
    const { elements, compte } = Q.lireSource(source, texte, { edition });
    return { source_id: source.id, statut: "reussie", compte, elements, motif: null, duree_ms: horloge() - t0 };
  } catch (e) {
    return { source_id: source.id, statut: "echec", compte: vide, elements: [], motif: Q.motifEchec(e, secrets), duree_ms: horloge() - t0 };
  }
}

/** Enregistre un passage complet. `supabase` = client service_role. Renvoie le résumé du passage. */
async function passageCollecte(supabase, outils) {
  const { Q, edition, declencheur = "planifie" } = outils;
  const { data: passage, error: e1 } = await supabase.from("invest_quotidien_passages")
    .insert({ edition, declencheur }).select("id").single();
  if (e1 || !passage) throw new Error(`passage non enregistré : ${e1?.message || "réponse vide"}`);
  const piste = {};
  const resultats = await Promise.all(Q.SOURCES_QUOTIDIEN.map((s) => collecterSource(s, { ...outils, piste })));
  const resume = { reussies: 0, echecs: 0, non_configurees: 0, nouveaux: 0, sources: {} };
  for (const r of resultats) {
    let { statut, motif } = r;
    let nouveaux = 0;
    if (statut === "reussie" && r.elements.length) {
      const lignes = r.elements.map((el) => ({ ...el, passage_id: passage.id }));
      const { data, error } = await supabase.from("invest_quotidien_elements")
        .upsert(lignes, { onConflict: "source_id,cle", ignoreDuplicates: true }).select("id");
      if (error) { statut = "echec"; motif = Q.motifEchec(`éléments lus mais non enregistrés : ${error.message}`); }
      else nouveaux = Array.isArray(data) ? data.length : 0;
    }
    const ligne = {
      passage_id: passage.id, source_id: r.source_id, statut, motif: statut === "reussie" ? null : motif,
      nb_lus: r.compte.lus, nb_retenus: statut === "reussie" ? r.compte.retenus : 0, nb_nouveaux: nouveaux,
      details: { anciens: r.compte.anciens, hors_sujet: r.compte.hors_sujet, illisibles: r.compte.illisibles }, duree_ms: r.duree_ms,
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

module.exports = { runQuotidienCollecte, passageCollecte, collecterSource, telechargerHttp };
