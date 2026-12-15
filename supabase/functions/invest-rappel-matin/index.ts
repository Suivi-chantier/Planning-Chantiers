// Edge Function : invest-rappel-matin (projet docs/projets/crm-rigueur-commerciaux.md, tâche 5).
// Rappel du matin des commerciaux Invest : chaque jour ouvré, chaque commercial ACTIF
// (utilisateurs.role = « commercial », actif) reçoit le nombre d'actions du jour et de prospects
// en retard de SES prospects, par notification sur le téléphone ET par e-mail.
//
// QUI APPELLE : le dispatcher Vercel seulement (api/_cron/cron-invest-rappel-matin.js,
// ?job=invest_rappel_matin, du lundi au vendredi à 7 h 30 Paris, planifié par pg_cron, migration
// *_invest_rappel_matin.sql). Porte : « Authorization: Bearer <clé serveur du projet> » vérifiée par
// _partage/pushServeur.estAppelServeur AVANT toute lecture (même porte que send-push et
// portail-recap-hebdo ; aucun nouveau secret ; « Verify JWT » activé, supabase/config.toml).
//
// CORPS JSON :
//   {}                                   envoi réel du jour (jour de Paris).
//   { dry_run: true, date?: "AAAA-MM-JJ" } essai : renvoie ce qui SERAIT envoyé (destinataires, comptes,
//                                        textes, canaux disponibles) ; aucun envoi, aucune écriture.
//                                        `date` n'est acceptée qu'en essai.
//
// RÈGLES (module pur _partage/investRappelMatin.mjs, comptes par journeeConseiller de
// _partage/prospectionSuivi.mjs : même chiffre que « Ma journée ») :
//   - samedi, dimanche : rien ;
//   - 0 action et 0 retard : aucun envoi (noté « rien_a_signaler ») ;
//   - lecture des utilisateurs, des prospects ou du journal impossible : AUCUN envoi, erreur 500 + log
//     (jamais un « 0 retard » qui n'a pas pu être calculé) ; commercial sans nom : « impossible », aucun envoi ;
//   - journal invest_rappels_matin : une ligne par commercial et par jour (unicité) ; réservation « en_cours »
//     AVANT l'envoi : un deuxième passage le même jour n'envoie jamais une seconde fois.
// Canaux : notification Web Push sur les appareils enregistrés du commercial (clés VAPID, comme send-push ;
// pas d'écriture dans la boîte de réception Rénovation) ; e-mail par l'API Gmail (mêmes secrets GMAIL_* que
// send-mission-daily-reminders). Un canal indisponible n'empêche pas l'autre ; le résultat de chacun est noté.
// La réponse ne contient jamais d'adresse e-mail.

import webpush from "npm:web-push@3.6.7"
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2"
import { estAppelServeur, lireClesVapid } from "../_partage/pushServeur.ts"
import { suiteReponseService } from "../_partage/pushRegles.mjs"
import { lireUtilisateurs } from "../_partage/utilisateursPush.ts"
import { planRappel, statutFinal, TYPE_RAPPEL } from "../_partage/investRappelMatin.mjs"

const json = (corps: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } })
const SITE = (Deno.env.get("PORTAIL_SITE_URL") || "https://planning-chantiers.vercel.app").replace(/\/+$/, "")
const court = (m: unknown) => String(m instanceof Error ? m.message : m ?? "").replace(/\s+/g, " ").trim().slice(0, 300)

/** Jour de Paris « AAAA-MM-JJ » (seule lecture de l'horloge, ici et pas dans le module pur). */
function jourParis(ms: number): string {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(ms))
}

// ── Lectures : toute erreur est levée (aucun envoi) ─────────────────────────────────────────────
async function lireProspects(admin: SupabaseClient) {
  // Mêmes lignes que la page Prospection (invest_prospects non supprimés) ; les fiches du CRM Clients
  // n'entrent jamais dans les comptes de « Ma journée ».
  const lignes: unknown[] = []
  for (let debut = 0; debut < 20000; debut += 1000) {
    const { data, error } = await admin.from("invest_prospects")
      .select("id, statut, responsable, prochaine_action, date_prochaine_action, date_rdv")
      .eq("is_deleted", false).order("id", { ascending: true }).range(debut, debut + 999)
    if (error) throw new Error(`lecture des prospects impossible : ${court(error.message)}`)
    lignes.push(...(data ?? []))
    if ((data ?? []).length < 1000) return lignes
  }
  throw new Error("lecture des prospects impossible : trop de lignes")
}

async function lireJournal(admin: SupabaseClient, jour: string): Promise<string[]> {
  const { data, error } = await admin.from("invest_rappels_matin").select("utilisateur_id").eq("jour", jour)
  if (error) throw new Error(`journal du rappel illisible : ${court(error.message)}`)
  return (data ?? []).map((l: { utilisateur_id: string }) => String(l.utilisateur_id))
}

// ── Notification sur le téléphone ───────────────────────────────────────────────────────────────
type Abonnement = { id: string; endpoint: string; p256dh: string; auth: string }

async function lireAppareils(admin: SupabaseClient, authId: string): Promise<Abonnement[]> {
  const { data, error } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", authId)
  if (error) throw new Error("lecture des appareils impossible")
  return (data ?? []) as Abonnement[]
}

async function envoyerPush(admin: SupabaseClient, appareils: Abonnement[], message: { titre: string; texte: string; lien: string }) {
  const corps = JSON.stringify({ title: message.titre, body: message.texte, url: message.lien, tag: `profero-${TYPE_RAPPEL}`, icon: "/pwa-192.png" })
  let reussis = 0
  for (const a of appareils) {
    let statut: number | null = null
    try {
      const rep = await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } }, corps,
        { TTL: 60 * 60 * 12, urgency: "high" })
      statut = rep?.statusCode ?? 201
    } catch (err) {
      statut = typeof (err as { statusCode?: number })?.statusCode === "number" ? (err as { statusCode: number }).statusCode : null
    }
    const suite = suiteReponseService(statut)
    if (suite === "supprimer") await admin.from("push_subscriptions").delete().eq("id", a.id)
    else if (suite === "marquer_utilise") {
      reussis++
      await admin.from("push_subscriptions").update({ last_used_at: new Date().toISOString() }).eq("id", a.id)
    }
  }
  return reussis > 0 ? "envoye" : "echec"
}

// ── E-mail (API Gmail, comme send-mission-daily-reminders) ─────────────────────────────────────
function gmailConfigure() {
  return ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "GMAIL_SENDER_EMAIL"].every((n) => !!Deno.env.get(n))
}

function base64UrlEncode(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let binary = ""
  bytes.forEach((b) => (binary += String.fromCharCode(b)))
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function encodeHeader(value: string): string {
  const bytes = new TextEncoder().encode(value || "")
  let binary = ""
  bytes.forEach((b) => (binary += String.fromCharCode(b)))
  return `=?UTF-8?B?${btoa(binary)}?=`
}

async function jetonGmail(): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: Deno.env.get("GMAIL_CLIENT_ID")!, client_secret: Deno.env.get("GMAIL_CLIENT_SECRET")!,
      refresh_token: Deno.env.get("GMAIL_REFRESH_TOKEN")!, grant_type: "refresh_token",
    }),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok || !j.access_token) throw new Error(`jeton Gmail refusé : ${court(j.error_description || j.error || res.status)}`)
  return j.access_token as string
}

async function envoyerEmail(jeton: string, p: { to: string; sujet: string; corps: string }) {
  const from = Deno.env.get("GMAIL_SENDER_EMAIL")!
  const mime = [
    `From: Profero Invest <${from}>`, `To: ${p.to}`, `Subject: ${encodeHeader(p.sujet)}`,
    "MIME-Version: 1.0", 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: 8bit", "", p.corps,
  ].join("\r\n")
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: base64UrlEncode(mime) }),
  })
  if (!res.ok) {
    const j = await res.json().catch(() => ({}))
    throw new Error(`Gmail a refusé l'envoi : ${court(j?.error?.message || res.status)}`)
  }
}

// ── Passage du jour ─────────────────────────────────────────────────────────────────────────────
async function passer(admin: SupabaseClient, jour: string, essai: boolean) {
  // Lectures d'abord : une seule erreur et rien ne part (levée → 500 + log).
  const utilisateurs = await lireUtilisateurs(admin)
  const prospects = await lireProspects(admin)
  const dejaTraites = essai ? [] : await lireJournal(admin, jour)
  const plan = planRappel({ jour, utilisateurs, prospects, chargement: "ok", dejaTraites, lienSite: SITE })
  if (!plan.jourOuvre) return { ok: true, jour, jour_ouvre: false, essai, lignes: [] }

  const parId = new Map(utilisateurs.map((u) => [String(u.id), u]))
  const cles = lireClesVapid()
  const emailPret = gmailConfigure()

  if (essai) {
    const lignes = []
    for (const l of plan.lignes) {
      const authId = parId.get(String(l.utilisateur_id))?.auth_id ?? null
      const appareils = authId ? (await lireAppareils(admin, authId)).length : 0
      lignes.push({
        nom: l.nom, statut: l.statut, actions: l.actions, retards: l.retards, raison: l.raison,
        notification: l.message ? { titre: l.message.titre, texte: l.message.texte } : null,
        email: l.message ? { sujet: l.message.sujet, corps: l.message.corps } : null,
        a_une_adresse: !!l.email, compte_de_connexion: !!authId, appareils,
      })
    }
    return { ok: true, jour, jour_ouvre: true, essai: true, notifications_configurees: cles.ok, email_configure: emailPret, lignes }
  }

  if (cles.ok) webpush.setVapidDetails(cles.sujet, cles.publique, cles.privee)
  let jeton: string | null = null
  let erreurJeton: string | null = null
  const resultat: Array<Record<string, unknown>> = []
  for (const l of plan.lignes) {
    if (l.statut === "deja_traite") { resultat.push({ nom: l.nom, statut: l.statut }); continue }
    // Réservation AVANT tout envoi (unicité commercial + jour) : seul le passage qui crée la ligne envoie.
    const statutInitial = l.statut === "a_envoyer" ? "en_cours" : l.statut
    const { data: reserve, error: eRes } = await admin.from("invest_rappels_matin").upsert({
      utilisateur_id: l.utilisateur_id, jour, statut: statutInitial, actions: l.actions, retards: l.retards,
      motif: l.raison,
    }, { onConflict: "utilisateur_id,jour", ignoreDuplicates: true }).select("id")
    if (eRes) { console.error("invest-rappel-matin : réservation impossible", l.nom, eRes.message); resultat.push({ nom: l.nom, statut: "erreur", motif: "journal non écrit : aucun envoi" }); continue }
    if (!reserve?.length) { resultat.push({ nom: l.nom, statut: "deja_traite" }); continue }
    if (l.statut !== "a_envoyer" || !l.message) { resultat.push({ nom: l.nom, statut: l.statut, motif: l.raison }); continue }

    // Notification sur le téléphone.
    let push = "sans_compte"
    try {
      const authId = parId.get(String(l.utilisateur_id))?.auth_id ?? null
      if (authId) {
        const appareils = await lireAppareils(admin, authId)
        push = !cles.ok ? "serveur_non_configure" : !appareils.length ? "aucun_appareil" : await envoyerPush(admin, appareils, l.message)
      }
    } catch (e) { push = "echec"; console.error("invest-rappel-matin : notification", l.nom, court(e)) }

    // E-mail.
    let email = "sans_adresse"
    if (l.email) {
      if (!emailPret) email = "non_configure"
      else {
        try {
          if (!jeton && !erreurJeton) { try { jeton = await jetonGmail() } catch (e) { erreurJeton = court(e) } }
          if (!jeton) throw new Error(erreurJeton || "jeton Gmail indisponible")
          await envoyerEmail(jeton, { to: l.email, sujet: l.message.sujet, corps: l.message.corps })
          email = "envoye"
        } catch (e) { email = "echec"; console.error("invest-rappel-matin : e-mail", l.nom, court(e)) }
      }
    }

    const fin = statutFinal({ push, email })
    await admin.from("invest_rappels_matin").update({
      statut: fin.statut, motif: fin.motif, push_statut: push, email_statut: email,
      envoye_le: fin.statut === "envoye" ? new Date().toISOString() : null, maj_le: new Date().toISOString(),
    }).eq("utilisateur_id", l.utilisateur_id).eq("jour", jour)
    resultat.push({ nom: l.nom, statut: fin.statut, actions: l.actions, retards: l.retards, notification: push, email })
  }
  return { ok: true, jour, jour_ouvre: true, essai: false, notifications_configurees: cles.ok, email_configure: emailPret, lignes: resultat }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405)
  // Porte serveur AVANT toute lecture.
  if (!(await estAppelServeur(req))) return json({ error: "Réservé aux appels du serveur." }, 401)
  const url = Deno.env.get("SUPABASE_URL")
  const cle = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!url || !cle) return json({ error: "Configuration serveur incomplète." }, 500)
  const admin = createClient(url, cle, { auth: { autoRefreshToken: false, persistSession: false } })
  try {
    const corps = await req.json().catch(() => ({}))
    const essai = corps?.dry_run === true
    if (corps?.date !== undefined && !essai) return json({ error: "« date » n'est acceptée qu'en essai (dry_run)." }, 400)
    const jour = essai && corps?.date ? String(corps.date).slice(0, 10) : jourParis(Date.now())
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return json({ error: "Date illisible (AAAA-MM-JJ)." }, 400)
    return json(await passer(admin, jour, essai))
  } catch (e) {
    // Lecture impossible : AUCUN envoi (jamais « 0 retard »), erreur visible dans les journaux.
    console.error("invest-rappel-matin : aucun envoi —", court(e))
    return json({ error: `Rappel non envoyé : ${court(e)}` }, 500)
  }
})
