import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { decisionAppelant, extraireJeton } from "../admin-users/autorisation.mjs"
import {
  PAGES_MAX, QONTO_API, cheminTransactions, debutFenetre, detailErreurQonto, enteteAuthorization,
  etatPublic, extraireComptes, messageErreurQonto, nettoyerMessage, nomOrganisation, pageSuivante,
  resultatCompte, resumeTest, validerDemande,
} from "./qontoConnexion.mjs"

// ─────────────────────────────────────────────────────────────────────────────
// qonto-connexion
// Projet « Banque connectée et toutes les factures », tâche 1.
//
// L'administrateur colle dans Réglages › Maintenance l'identifiant (login) et
// la clé secrète de l'API Business Qonto, puis teste la connexion.
//
// Actions (POST JSON, réservé aux utilisateurs role=admin actifs — même règle
// que admin-users, décision importée de admin-users/autorisation.mjs) :
//   { action: "etat" }                       → connecté ou non, date, 4 derniers caractères
//   { action: "enregistrer", login, cle }    → range la clé côté serveur
//   { action: "tester" }                     → lit les comptes et compte les mouvements
//
// LA CLÉ NE SORT JAMAIS : elle est rangée dans public.qonto_connexion, table
// fermée au navigateur (RLS sans aucune policy permissive, droits retirés à
// anon et authenticated) et lue ici avec la clé service role. Aucune réponse
// ne contient la clé : au plus ses 4 derniers caractères (etatPublic). Elle
// n'est jamais journalisée ; les messages de Qonto sont nettoyés
// (nettoyerMessage) avant d'être renvoyés.
//
// LECTURE SEULE CHEZ QONTO : uniquement des GET.
//   GET /v2/organization?include_external_accounts=true
//   GET /v2/transactions?bank_account_id=…&settled_at_from=…&per_page=100&current_page=N
// Rien n'est enregistré dans la base à part la clé : le test ne stocke aucun
// compte ni aucun mouvement.
//
// Secrets : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (injectés par Supabase).
// Déploiement :
//   npx supabase functions deploy qonto-connexion --project-ref <ref-projet>
//   (« Verify JWT » activé, voir supabase/config.toml)
// ─────────────────────────────────────────────────────────────────────────────

const TIMEOUT_MS = 15_000

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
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

// Compte les mouvements d'un compte depuis `depuis`, page par page.
async function compterMouvements(
  compte: { id: string | null; iban: string | null },
  depuis: string,
  auth: string,
  secrets: string[],
) {
  // bank_account_id d'abord ; si Qonto refuse ce paramètre (400/422) et que
  // l'IBAN est connu, nouvel essai avec l'IBAN (ancienne forme de l'API).
  const variantes = [
    compte.id ? { compteId: compte.id, iban: null } : null,
    compte.iban ? { compteId: null, iban: compte.iban } : null,
  ].filter(Boolean) as { compteId: string | null; iban: string | null }[]
  if (!variantes.length) return { ok: false, statut: null, message: "Compte sans identifiant ni IBAN : mouvements non demandés." }

  let derniereErreur: Lecture | null = null
  for (const v of variantes) {
    let page = 1
    let nombre = 0
    let total: number | null = null
    let pages = 0
    let erreur: Lecture | null = null
    while (true) {
      const r = await qontoGet(cheminTransactions({ ...v, depuis, page }), auth, secrets)
      if (!r.ok) { erreur = r; break }
      const liste = Array.isArray(r.data?.transactions) ? r.data.transactions : null
      if (!liste) {
        erreur = { ok: false, statut: r.statut, message: "Réponse de Qonto sans liste de mouvements : format inattendu." }
        break
      }
      nombre += liste.length
      pages++
      if (total === null && Number.isInteger(r.data?.meta?.total_count)) total = r.data.meta.total_count
      const suivante = pageSuivante(r.data?.meta, page)
      if (suivante === null) return { ok: true, nombre, total, tronque: false }
      if (pages >= PAGES_MAX) return { ok: true, nombre, total, tronque: true }
      page = suivante
    }
    derniereErreur = erreur
    if (!(erreur && !erreur.ok && (erreur.statut === 400 || erreur.statut === 422))) break
  }
  const e = derniereErreur as { ok: false; statut: number; message: string }
  return { ok: false, statut: e.statut, message: e.message }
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
    // ── Authentification de l'appelant : admin actif uniquement ──────────────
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

    // ── Demande ───────────────────────────────────────────────────────────────
    const demande = validerDemande(await req.json().catch(() => ({})))
    if (!demande.ok) return json({ error: demande.erreur }, demande.statut)

    const lireLigne = async () => {
      const { data, error } = await admin
        .from("qonto_connexion")
        .select("login, cle_secrete, enregistre_le, enregistre_par")
        .eq("id", 1)
        .maybeSingle()
      if (error) throw new Error("Lecture de la connexion Qonto impossible.")
      return data
    }

    if (demande.action === "etat") {
      return json({ ok: true, ...etatPublic(await lireLigne()) })
    }

    if (demande.action === "enregistrer") {
      const { error } = await admin.from("qonto_connexion").upsert({
        id: 1,
        login: demande.login,
        cle_secrete: demande.cle,
        enregistre_le: new Date().toISOString(),
        enregistre_par: appelant!.email!.toLowerCase(),
      }, { onConflict: "id" })
      if (error) return json({ error: "Enregistrement impossible." }, 500)
      return json({ ok: true, ...etatPublic(await lireLigne()) })
    }

    if (demande.action === "tester") {
      const ligne = await lireLigne()
      if (!ligne?.login || !ligne?.cle_secrete) {
        return json({ ok: false, error: "Aucune clé Qonto enregistrée : collez d'abord l'identifiant et la clé." }, 409)
      }
      const secrets = [ligne.cle_secrete]
      const auth = enteteAuthorization(ligne.login, ligne.cle_secrete)
      const maintenant = new Date().toISOString()
      const depuis = debutFenetre(maintenant)

      const org = await qontoGet("/organization?include_external_accounts=true", auth, secrets)
      if (!org.ok) {
        return json({ ok: false, qonto_status: org.statut, error: org.message, fenetre: { du: depuis, au: maintenant } })
      }
      const comptes = extraireComptes(org.data)
      const resultats = []
      for (const c of comptes) {
        resultats.push(resultatCompte(c, await compterMouvements(c, depuis, auth, secrets)))
      }
      return json({
        ok: true,
        organisation: nomOrganisation(org.data),
        fenetre: { du: depuis, au: maintenant },
        comptes: resultats,
        resume: resumeTest(resultats),
      })
    }

    return json({ error: "Action inconnue." }, 400)
  } catch (err) {
    return json({ error: nettoyerMessage((err as Error).message) || "Erreur inattendue." }, 500)
  }
})
