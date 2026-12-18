// Edge Function : portail-recap-hebdo (Portail client Invest v2, tâche 14).
// Récapitulatif hebdomadaire par e-mail à chaque client qui a un accès ACTIF à son espace client,
// au MODÈLE UNIQUE des e-mails clients, par la messagerie Profero (Apps Script, comme l'invitation).
//
// QUI APPELLE : le dispatcher Vercel seulement (api/_cron/cron-portail-recap.js, ?job=portail_recap_hebdo
// le vendredi à 16 h 05 Paris, planifié par pg_cron ; ?job=portail_recap_apercu à la main). Porte :
// « Authorization: Bearer <clé serveur du projet> » vérifiée par _partage/pushServeur.estAppelServeur
// (même porte que send-push ; aucun nouveau secret ; « Verify JWT » activé, supabase/config.toml).
//
// MODES (corps JSON) :
//   { mode: "hebdo" }  pour chaque client à accès actif :
//     1. lit ce que voit le client (fonction de la base portail_recap_donnees, vues portail_*) et le dernier
//        récapitulatif ENVOYÉ (pièces et actions déjà signalées) ;
//     2. calcule le contenu (module pur _partage/portailRecapHebdo.mjs) ;
//     3. écrit UNE ligne du journal invest_portail_recaps pour la semaine ISO :
//          erreur      une donnée illisible, une adresse illisible, un e-mail refusé par le modèle ou un envoi
//                      en échec : AUCUN e-mail, motif noté ;
//          rien_a_dire ni nouveauté sur le dossier ni actualité validée de la semaine : AUCUN e-mail ;
//          bloque      interrupteur planning_config « portail_recap_hebdo » coupé (livré coupé) : rien ne part ;
//          en_cours → envoye : réservation AVANT l'envoi, puis confirmation. Une semaine déjà « envoye » ou
//                      « en_cours » n'est jamais retraitée (jamais deux envois).
//   { mode: "apercu", clientId, destinataire }  le récapitulatif d'UN client, envoyé à une adresse
//     @groupe-profero.com d'un collaborateur ACTIF (jamais au client), objet préfixé « [Aperçu] ». N'écrit
//     rien dans le journal ; ne dépend pas de l'interrupteur. Même contenu que le mode hebdo.
//     Semaine sans nouveauté ni actualité : rien n'est envoyé.
// ACTUALITÉS (règle de Matthieu du 18/12/2026) : une semaine sans nouveauté sur le dossier, l'e-mail met en avant
// au plus 3 articles du quotidien immobilier validés pendant la période. Lus UNE fois par passage, en SELECT avec
// la clé de service (comme api/_lib/actualitesPubliquesRoute.js) : l'interrupteur planning_config
// « portail_actualites_clients » puis invest_quotidien_articles, statut « valide », colonnes COLONNES_ACTUALITES,
// les 20 plus récents — les mêmes filtres que la fonction portail_actualites de l'espace client. Informations
// générales, liées à aucun client : aucune policy, aucune vue, aucune fonction SECURITY DEFINER n'est touchée.
// La réponse ne contient que des comptes et des identifiants techniques (jamais d'adresse ni de contenu).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { estAppelServeur } from "../_partage/pushServeur.ts";
import {
  contenuRecap, construireEmailRecap, lireInterrupteur, lienEspaceClient, destinataireApercu, fenetreRecap, actualitesRecap,
  CLE_INTERRUPTEUR, CLE_INTERRUPTEUR_ACTUALITES, COLONNES_ACTUALITES, ARTICLES_SERVIS_MAX, MOTIF_BLOQUE, ErreurModeleEmail,
} from "../_partage/portailRecapHebdo.mjs";

const json = (corps: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
const SITE = (Deno.env.get("PORTAIL_SITE_URL") || "https://app.groupe-profero.com").replace(/\/+$/, "");
const EXPEDITEUR = "og@groupe-profero.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAFOND_CLIENTS = 300;
const court = (m: unknown) => String(m instanceof Error ? m.message : m ?? "").replace(/\s+/g, " ").trim().slice(0, 300);

// deno-lint-ignore no-explicit-any
type Sb = any;

/** Messagerie Profero (Apps Script) : même appel que l'invitation au portail. */
async function envoyerMessagerie(p: { to: string; sujet: string; texte: string; html: string; clientNom: string; clientId: string }) {
  const scriptUrl = Deno.env.get("GOOGLE_APPS_SCRIPT_WEBAPP_URL") || "";
  const scriptSecret = Deno.env.get("GOOGLE_APPS_SCRIPT_SECRET") || "";
  if (!scriptUrl || !scriptSecret) return { ok: false, motif: "messagerie Profero non configurée" };
  try {
    const rep = await fetch(scriptUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        secret: scriptSecret, mode: "email", to: p.to, subject: p.sujet, body: p.texte, htmlBody: p.html,
        responsable: "", client: p.clientNom, source: "profero-invest",
        sourceEmail: EXPEDITEUR, senderEmail: EXPEDITEUR, actionId: "portail-recap-hebdo", clientId: p.clientId,
      }),
      redirect: "follow",
    });
    const brut = await rep.text();
    let j: Record<string, unknown> = {};
    try { j = brut ? JSON.parse(brut) : {}; } catch { j = { ok: false }; }
    return rep.ok && j.ok !== false ? { ok: true, motif: "" } : { ok: false, motif: `messagerie Profero : refus (${rep.status})` };
  } catch (e) {
    return { ok: false, motif: `messagerie Profero injoignable : ${court(e)}` };
  }
}

/** Ce que voit le client + dernier récapitulatif envoyé + adresse de connexion. Toute erreur est levée. */
async function lireClient(admin: Sb, clientId: string) {
  const { data: donnees, error: e1 } = await admin.rpc("portail_recap_donnees", { p_client_id: clientId });
  if (e1) throw new Error(`lecture impossible : ${court(e1.message)}`);
  const { data: prec, error: e2 } = await admin.from("invest_portail_recaps").select("elements")
    .eq("client_id", clientId).eq("statut", "envoye").order("envoye_le", { ascending: false }).limit(1);
  if (e2) throw new Error(`journal illisible : ${court(e2.message)}`);
  let email = "";
  if (donnees?.compte_portail === true) {
    const { data: u, error: e3 } = await admin.auth.admin.getUserById(String(donnees.auth_user_id || ""));
    if (e3 || !u?.user) throw new Error("adresse de connexion du client illisible");
    email = String(u.user.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.endsWith("@profero.local")) throw new Error("adresse de connexion du client inutilisable");
  }
  return { donnees, precedent: prec?.[0]?.elements ?? null, email };
}

/**
 * Actualités que l'espace client affiche : interrupteur, puis articles validés (lecture seule, mêmes filtres que
 * portail_actualites). Aucune erreur levée : une lecture impossible devient { etat: "erreur" } (module pur).
 */
async function lireActualites(admin: Sb) {
  const { data: cfg, error: eCfg } = await admin.from("planning_config").select("value").eq("key", CLE_INTERRUPTEUR_ACTUALITES).maybeSingle();
  if (eCfg) return actualitesRecap({ erreurReglage: court(eCfg.message) || "erreur" });
  const reglage = cfg?.value ?? null;
  const { data: lignes, error: eArt } = await admin.from("invest_quotidien_articles").select(COLONNES_ACTUALITES.join(", "))
    .eq("statut", "valide").order("edition", { ascending: false }).order("decide_le", { ascending: false }).limit(ARTICLES_SERVIS_MAX);
  return actualitesRecap({ reglage, lignes: eArt ? null : lignes, erreurLignes: eArt ? court(eArt.message) || "erreur" : "" });
}

/**
 * Écrit la ligne de la semaine sans jamais écraser un « envoye » ni un « en_cours » :
 * insertion si absente, sinon mise à jour seulement depuis erreur / rien_a_dire / bloque.
 * @returns true si la ligne a été écrite (pour « en_cours » : la réservation est acquise).
 */
async function ecrire(admin: Sb, ligne: Record<string, unknown>) {
  const maintenant = new Date().toISOString();
  const l = { ...ligne, maj_le: maintenant };
  const { data: ins, error: eIns } = await admin.from("invest_portail_recaps")
    .upsert(l, { onConflict: "client_id,semaine", ignoreDuplicates: true }).select("id");
  if (eIns) throw new Error(`journal non écrit : ${court(eIns.message)}`);
  if (ins?.length) return true;
  const { data: maj, error: eMaj } = await admin.from("invest_portail_recaps").update(l)
    .eq("client_id", l.client_id).eq("semaine", l.semaine).in("statut", ["erreur", "rien_a_dire", "bloque"]).select("id");
  if (eMaj) throw new Error(`journal non écrit : ${court(eMaj.message)}`);
  return !!maj?.length;
}

async function modeHebdo(admin: Sb) {
  const maintenant = new Date().toISOString();
  const f = fenetreRecap(maintenant);
  if (!f?.semaine) return json({ ok: false, error: "date du calcul illisible" }, 500);
  const periode = { periode_debut: f.debut, periode_fin: f.fin };

  const { data: cfg, error: eCfg } = await admin.from("planning_config").select("value").eq("key", CLE_INTERRUPTEUR).maybeSingle();
  const inter = lireInterrupteur(eCfg ? null : cfg?.value ?? null, { erreurLecture: !!eCfg });

  const { data: comptes, error: eComptes } = await admin.from("invest_portail_comptes").select("client_id").eq("statut", "actif").limit(PLAFOND_CLIENTS * 2);
  if (eComptes) return json({ ok: false, error: `comptes portail illisibles : ${court(eComptes.message)}` }, 500);
  const clients = [...new Set((comptes || []).map((c: { client_id: string }) => c.client_id))].slice(0, PLAFOND_CLIENTS) as string[];
  const actualites = await lireActualites(admin);

  const bilan: Record<string, number> = { envoye: 0, rien_a_dire: 0, erreur: 0, bloque: 0, deja_traite: 0, journal_en_echec: 0 };
  const erreursJournal: string[] = [];
  for (const clientId of clients) {
    try {
      const { data: deja } = await admin.from("invest_portail_recaps").select("statut").eq("client_id", clientId).eq("semaine", f.semaine).maybeSingle();
      if (deja && (deja.statut === "envoye" || deja.statut === "en_cours")) { bilan.deja_traite++; continue; }
      const base = { client_id: clientId, semaine: f.semaine, ...periode };

      let lu: { donnees: unknown; precedent: unknown; email: string };
      try { lu = await lireClient(admin, clientId); }
      catch (e) { await ecrire(admin, { ...base, statut: "erreur", motif: court(e), sujet: null, destinataire: null, elements: {}, envoye_le: null }); bilan.erreur++; continue; }

      const contenu = contenuRecap({ donnees: lu.donnees, maintenant, precedent: lu.precedent, actualites });
      if (contenu.decision === "erreur") { await ecrire(admin, { ...base, statut: "erreur", motif: contenu.motif, sujet: null, destinataire: null, elements: contenu.elements, envoye_le: null }); bilan.erreur++; continue; }
      if (contenu.decision === "rien_a_dire") { await ecrire(admin, { ...base, statut: "rien_a_dire", motif: contenu.motif, sujet: null, destinataire: null, elements: contenu.elements, envoye_le: null }); bilan.rien_a_dire++; continue; }

      let courriel: { sujet: string; html: string; texte: string };
      try { courriel = construireEmailRecap({ contenu, lienEspace: lienEspaceClient(SITE) }); }
      catch (e) {
        const motif = e instanceof ErreurModeleEmail ? `e-mail refusé par le modèle des e-mails clients (${e.code}, ${e.champ})` : `e-mail non construit : ${court(e)}`;
        await ecrire(admin, { ...base, statut: "erreur", motif, sujet: null, destinataire: null, elements: contenu.elements, envoye_le: null }); bilan.erreur++; continue;
      }

      if (!inter.envoiReel) {
        await ecrire(admin, { ...base, statut: "bloque", motif: inter.motif || MOTIF_BLOQUE, sujet: courriel.sujet, destinataire: lu.email, elements: contenu.elements, envoye_le: null });
        bilan.bloque++; continue;
      }

      // Réservation AVANT l'envoi : deux passages simultanés ne peuvent pas envoyer deux fois.
      const reserve = await ecrire(admin, { ...base, statut: "en_cours", motif: null, sujet: courriel.sujet, destinataire: lu.email, elements: contenu.elements, envoye_le: null });
      if (!reserve) { bilan.deja_traite++; continue; }
      const nom = [contenu.client?.prenom, contenu.client?.nom].filter(Boolean).join(" ");
      const envoi = await envoyerMessagerie({ to: lu.email, sujet: courriel.sujet, texte: courriel.texte, html: courriel.html, clientNom: nom, clientId });
      const fin = new Date().toISOString();
      const { error: eFin } = await admin.from("invest_portail_recaps").update(envoi.ok
        ? { statut: "envoye", motif: null, envoye_le: fin, maj_le: fin }
        : { statut: "erreur", motif: envoi.motif, envoye_le: null, maj_le: fin })
        .eq("client_id", clientId).eq("semaine", f.semaine).eq("statut", "en_cours");
      if (eFin) { bilan.journal_en_echec++; erreursJournal.push(`${clientId} : ${court(eFin.message)}`); }
      if (envoi.ok) bilan.envoye++; else bilan.erreur++;
    } catch (e) {
      bilan.journal_en_echec++;
      erreursJournal.push(`${clientId} : ${court(e)}`);
    }
  }
  return json({ ok: erreursJournal.length === 0, mode: "hebdo", semaine: f.semaine, envoi_reel: inter.envoiReel, clients: clients.length, bilan, erreurs_journal: erreursJournal });
}

async function modeApercu(admin: Sb, corps: Record<string, unknown>) {
  const clientId = String(corps.clientId || "");
  if (!UUID.test(clientId)) return json({ ok: false, error: "Client invalide." }, 400);
  const { data: collab, error: eCollab } = await admin.from("utilisateurs").select("email").eq("actif", true).ilike("email", "%@groupe-profero.com");
  if (eCollab) return json({ ok: false, error: "Collaborateurs illisibles : aperçu non envoyé." }, 500);
  let lu: { donnees: unknown; precedent: unknown; email: string };
  try { lu = await lireClient(admin, clientId); } catch (e) { return json({ ok: false, envoye: false, error: court(e) }, 500); }
  const dest = destinataireApercu(corps.destinataire, { collaborateursActifs: (collab || []).map((c: { email: string }) => c.email), adresseClient: lu.email });
  if (!dest.ok) return json({ ok: false, envoye: false, error: dest.motif }, 422);
  const actualites = await lireActualites(admin);
  const contenu = contenuRecap({ donnees: lu.donnees, maintenant: new Date().toISOString(), precedent: lu.precedent, actualites });
  if (contenu.decision !== "envoyer") return json({ ok: true, envoye: false, decision: contenu.decision, motif: contenu.motif, semaine: contenu.semaine });
  let courriel: { sujet: string; html: string; texte: string };
  try { courriel = construireEmailRecap({ contenu, lienEspace: lienEspaceClient(SITE), apercu: true }); }
  catch (e) { return json({ ok: false, envoye: false, error: e instanceof ErreurModeleEmail ? `e-mail refusé par le modèle (${e.code}, ${e.champ})` : court(e) }, 500); }
  const envoi = await envoyerMessagerie({ to: dest.email, sujet: courriel.sujet, texte: courriel.texte, html: courriel.html, clientNom: "Aperçu", clientId });
  return json({ ok: envoi.ok, envoye: envoi.ok, decision: "envoyer", type: contenu.type, semaine: contenu.semaine, nouveautes: contenu.nouveautes.length, actualites: contenu.actualites.length, ...(envoi.ok ? {} : { error: envoi.motif }) }, envoi.ok ? 200 : 502);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "Méthode non autorisée." }, 405);
  if (!(await estAppelServeur(req))) return json({ ok: false, error: "Appel réservé au serveur." }, 401);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const cleService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !cleService) return json({ ok: false, error: "Configuration serveur incomplète." }, 500);
  let corps: Record<string, unknown> = {};
  try { corps = await req.json(); } catch { corps = {}; }
  const admin = createClient(url, cleService, { auth: { persistSession: false, autoRefreshToken: false } });
  const mode = String(corps.mode || "hebdo");
  if (mode === "hebdo") return await modeHebdo(admin);
  if (mode === "apercu") return await modeApercu(admin, corps);
  return json({ ok: false, error: "Mode inconnu." }, 400);
});
