import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { decisionAppelant, extraireJeton } from "../admin-users/autorisation.mjs"
import {
  QONTO_API, detailErreurQonto, enteteAuthorization, messageErreurQonto, nettoyerMessage,
} from "../qonto-connexion/qontoConnexion.mjs"
import {
  cheminPiece, miseEnFormePiece, pieceEnErreur, piecesAutorisees, reponseJustificatifs, validerDemande,
} from "./qontoJustificatif.mjs"

// ─────────────────────────────────────────────────────────────────────────────
// qonto-justificatif
// Projet « Banque connectée et toutes les factures », tâche 10.
//
// Affiche À LA DEMANDE les justificatifs déjà déposés dans Qonto pour un
// mouvement de la page Banque. Rien n'est enregistré : ni fichier, ni adresse,
// ni trace dans la base.
//
// POST JSON { mouvement_id, piece_id? } — réservé aux utilisateurs role=admin
// actifs (même règle que qonto-connexion et admin-users, décision importée de
// admin-users/autorisation.mjs). La passerelle exige un jeton (verify_jwt).
//
// Contrôles, dans l'ordre :
//   1. appelant = admin actif (sinon 401 / 403, avant toute lecture) ;
//   2. le mouvement existe en base (transactions_bancaires) et la pièce
//      demandée figure dans SES attachment_ids (sinon 404 / 403 / 409, sans
//      appel à Qonto) : on ne sert jamais une pièce Qonto quelconque ;
//   3. clé lue dans qonto_connexion (table fermée au navigateur, clé service
//      role) ; jamais renvoyée ni journalisée, messages de Qonto nettoyés.
//
// LECTURE SEULE CHEZ QONTO : uniquement
//   GET /v2/attachments/{id}
// La réponse donne le nom, le type, la taille et une adresse de
// téléchargement temporaire fournie par Qonto, renvoyée telle quelle à
// l'écran (ouverture dans un nouvel onglet). Sans adresse : erreur lisible.
//
// Secrets : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (injectés par Supabase).
// Déploiement : « Verify JWT » activé (supabase/config.toml).
// ─────────────────────────────────────────────────────────────────────────────

const TIMEOUT_MS = 15_000

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  })

type Lecture =
  | { ok: true; statut: number; data: any }
  | { ok: false; statut: number; message: string }

// GET en lecture seule sur l'API Qonto, avec délai maximal. Ne journalise ni
// les en-têtes ni le corps.
async function qontoGet(chemin: string, auth: string, secrets: string[]): Promise<Lecture> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${QONTO_API}${chemin}`, {
      method: "GET",
      headers: { Authorization: auth, Accept: "application/json" },
      signal: ctrl.signal,
    })
    if (!res.ok) {
      let detail = ""
      try {
        detail = nettoyerMessage(detailErreurQonto(await res.json()), secrets)
      } catch { /* corps non JSON */ }
      return { ok: false, statut: res.status, message: messageErreurQonto(res.status, detail) }
    }
    const data = await res.json().catch(() => null)
    return { ok: true, statut: res.status, data }
  } catch (_e) {
    return { ok: false, statut: 0, message: messageErreurQonto(0) }
  } finally {
    clearTimeout(timer)
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)

  const url = Deno.env.get("SUPABASE_URL")
  const cleService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!url || !cleService) return json({ error: "Configuration serveur incomplète." }, 500)

  const admin = createClient(url, cleService, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  try {
    // ── 1. Appelant : admin actif uniquement ─────────────────────────────────
    const jwt = extraireJeton(req.headers.get("Authorization"))
    if (!jwt) return json({ error: "Non authentifié." }, 401)
    const { data: { user: appelant }, error: appelantErr } = await admin.auth.getUser(jwt)

    let profil = null
    if (!appelantErr && appelant?.email) {
      const { data } = await admin
        .from("utilisateurs")
        .select("role, actif")
        .eq("email", appelant.email.toLowerCase())
        .maybeSingle()
      profil = data
    }
    const decision = decisionAppelant({ appelant: appelantErr ? null : appelant, profil })
    if (!decision.autorise) return json({ error: decision.erreur }, decision.statut)

    // ── 2. Demande, mouvement en base, pièce appartenant au mouvement ────────
    const demande = validerDemande(await req.json().catch(() => ({})))
    if (!demande.ok) return json({ error: demande.erreur }, demande.statut)

    const { data: mouvement, error: mvtErr } = await admin
      .from("transactions_bancaires")
      .select("id, attachment_ids")
      .eq("id", demande.mouvementId)
      .maybeSingle()
    if (mvtErr) return json({ error: "Lecture du mouvement impossible." }, 500)
    const autorisees = piecesAutorisees(mouvement, demande.pieceId)
    if (!autorisees.ok) return json({ error: autorisees.erreur }, autorisees.statut)

    // ── 3. Clé Qonto (jamais renvoyée) ───────────────────────────────────────
    const { data: ligne, error: cleErr } = await admin
      .from("qonto_connexion")
      .select("login, cle_secrete")
      .eq("id", 1)
      .maybeSingle()
    if (cleErr) return json({ error: "Lecture de la connexion Qonto impossible." }, 500)
    if (!ligne?.login || !ligne?.cle_secrete) {
      return json({ error: "Aucune clé Qonto enregistrée : la connexion se règle dans Réglages › Maintenance." }, 409)
    }
    const secrets = [ligne.cle_secrete]
    const auth = enteteAuthorization(ligne.login, ligne.cle_secrete)

    // ── 4. Lecture chez Qonto, pièce par pièce ───────────────────────────────
    const pieces = []
    for (const id of autorisees.ids) {
      const r = await qontoGet(cheminPiece(id), auth, secrets)
      pieces.push(r.ok ? miseEnFormePiece(id, r.data, new Date().toISOString()) : pieceEnErreur(id, r.message))
    }
    const rep = reponseJustificatifs(pieces, { tronque: autorisees.tronque, obtenuLe: new Date().toISOString() })
    return json(rep, rep.ok ? 200 : 502)
  } catch (err) {
    return json({ error: nettoyerMessage((err as Error).message) || "Erreur inattendue." }, 500)
  }
})
