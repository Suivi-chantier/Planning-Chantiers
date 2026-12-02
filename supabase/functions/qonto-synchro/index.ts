import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { decisionAppelant, extraireJeton } from "../admin-users/autorisation.mjs"
import {
  PAR_PAGE, QONTO_API, cheminTransactions, detailErreurQonto, enteteAuthorization, messageErreurQonto,
  nettoyerMessage, pageSuivante,
} from "../qonto-connexion/qontoConnexion.mjs"
import {
  PAGES_MAX_SYNCHRO, bilanCompte, debutLecture, lignesComptes, lignesPage, limiteVerrou, messageNonLu429,
  resumeSynchro, validerDemande,
} from "./qontoSynchro.mjs"

// ─────────────────────────────────────────────────────────────────────────────
// qonto-synchro
// Projet « Banque connectée et toutes les factures », tâches 2+3.
//
// Importe les comptes et les mouvements bancaires (comptes Qonto + compte
// Crédit Agricole relié à Qonto) dans comptes_bancaires et
// transactions_bancaires.
//
// QUI PEUT APPELER (verify_jwt = false : la porte est dans le code)
//   (a) le passage automatique toutes les 15 minutes (pg_cron « qonto-synchro »)
//       avec l'en-tête x-progbat-cron-secret = PROGBAT_BILLING_CRON_SECRET, le
//       même secret serveur que progbat-billing-sync-cron et
//       progbat-devis-statut-cron (lu par le cron dans le coffre Vault
//       « progbat_billing_cron_secret ») ;
//   (b) un administrateur actif (futur bouton « Synchroniser maintenant » de
//       la page Banque) : jeton de session vérifié ici, même règle que
//       admin-users (decisionAppelant). Tout autre appel est refusé.
//
// LECTURE SEULE CHEZ QONTO : uniquement des GET.
//   GET /v2/organization?include_external_accounts=true
//   GET /v2/transactions?bank_account_id=…&settled_at_from=…&per_page=100&current_page=N
//
// ÉCRITURES (base Profero uniquement, clé service role) :
//   - comptes_bancaires : upsert par identifiant Qonto ;
//   - transactions_bancaires : upsert par identifiant Qonto du mouvement —
//     aucun doublon, une ligne modifiée chez Qonto est mise à jour. AUCUNE
//     suppression, jamais ;
//   - qonto_synchro_verrou : un seul passage à la fois.
//
// Premier passage d'un compte : depuis le 01/01/2026. Ensuite : depuis la
// dernière synchronisation complète moins 3 jours. derniere_synchro_le n'est
// écrite que si le compte a été lu en entier ; sinon derniere_synchro_erreur
// reçoit la raison. Si Qonto répond 429 (trop d'appels), le passage s'arrête
// tout de suite ; les comptes non lus le notent et seront relus au passage
// suivant.
//
// La clé Qonto est lue dans qonto_connexion (tâche 1) et ne sort jamais : ni
// réponse, ni journal. Les réponses ne contiennent que des nombres agrégés.
//
// Déploiement :
//   npx supabase functions deploy qonto-synchro --no-verify-jwt --project-ref <ref-projet>
// ─────────────────────────────────────────────────────────────────────────────

const TIMEOUT_MS = 20_000
// Garde-fou de durée : au-delà, les comptes restants sont reportés au passage suivant.
const DUREE_MAX_MS = 110_000

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

async function egal(a: string, b: string) {
  if (!a || !b) return false
  const e = new TextEncoder()
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", e.encode(a)), crypto.subtle.digest("SHA-256", e.encode(b))])
  const u = new Uint8Array(x), v = new Uint8Array(y)
  let d = 0
  for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i]
  return d === 0
}

type Lecture =
  | { ok: true; statut: number; data: any }
  | { ok: false; statut: number; message: string }

// GET en lecture seule sur l'API Qonto. Ne journalise ni les en-têtes ni le corps.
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
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  const url = Deno.env.get("SUPABASE_URL")
  const cleService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!url || !cleService) return json({ ok: false, error: "Configuration serveur incomplète." }, 500)
  const admin = createClient(url, cleService, { auth: { autoRefreshToken: false, persistSession: false } })

  // ── Porte : secret du cron, sinon administrateur actif ─────────────────────
  let appelePar = ""
  const secretCron = Deno.env.get("PROGBAT_BILLING_CRON_SECRET") || ""
  const secretRecu = req.headers.get("x-progbat-cron-secret") || ""
  if (secretRecu) {
    if (!secretCron) return json({ ok: false, error: "Déclencheur non configuré : secret serveur absent." }, 500)
    if (!(await egal(secretRecu, secretCron))) return json({ ok: false, error: "Appel non autorisé." }, 401)
    appelePar = "cron"
  } else {
    const jwt = extraireJeton(req.headers.get("Authorization"))
    if (!jwt) return json({ ok: false, error: "Non authentifié." }, 401)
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
    if (!decision.autorise) return json({ ok: false, error: decision.erreur }, decision.statut)
    appelePar = `admin:${appelant!.email!.toLowerCase()}`.slice(0, 200)
  }

  const demande = validerDemande(await req.json().catch(() => ({})))
  if (!demande.ok) return json({ ok: false, error: demande.erreur }, demande.statut)

  // ── Verrou : un seul passage à la fois ─────────────────────────────────────
  const debutPassage = new Date().toISOString()
  const { data: verrou, error: verrouErr } = await admin
    .from("qonto_synchro_verrou")
    .update({ pris_le: debutPassage, pris_par: appelePar, libere_le: null })
    .eq("id", 1)
    .or(`pris_le.is.null,pris_le.lt."${limiteVerrou(debutPassage)}"`)
    .select("id")
  if (verrouErr) return json({ ok: false, error: "Verrou de synchronisation illisible." }, 500)
  if (!verrou || verrou.length === 0) {
    return json({ ok: true, deja_en_cours: true, message: "Un passage de synchronisation est déjà en cours : rien de lancé." })
  }

  const t0 = Date.now()
  try {
    const { data: connexion, error: cnxErr } = await admin
      .from("qonto_connexion")
      .select("login, cle_secrete")
      .eq("id", 1)
      .maybeSingle()
    if (cnxErr) return json({ ok: false, error: "Lecture de la connexion Qonto impossible." }, 500)
    if (!connexion?.login || !connexion?.cle_secrete) {
      return json({ ok: false, error: "Aucune clé Qonto enregistrée (Réglages › Maintenance)." }, 409)
    }
    const secrets = [connexion.cle_secrete]
    const auth = enteteAuthorization(connexion.login, connexion.cle_secrete)

    // Note une erreur sur des comptes déjà connus (jamais d'avancée de derniere_synchro_le).
    const noterErreur = async (ids: string[], message: string) => {
      if (!ids.length) return
      const maintenant = new Date().toISOString()
      await admin.from("comptes_bancaires").update(bilanCompte({ complet: false, message }, maintenant)).in("id", ids)
    }

    // ── 1. Comptes ────────────────────────────────────────────────────────────
    const org = await qontoGet("/organization?include_external_accounts=true", auth, secrets)
    const { data: connus } = await admin.from("comptes_bancaires").select("id, qonto_id").eq("actif", true)
    if (!org.ok) {
      await noterErreur((connus || []).map((c) => c.id), org.message)
      console.log(`[qonto-synchro] ${appelePar} organisation illisible (${org.statut})`)
      return json({ ok: false, qonto_status: org.statut, error: org.message }, 502)
    }
    const { lignes: lignesC, ecartes } = lignesComptes(org.data, new Date().toISOString())
    const { data: comptes, error: upCErr } = await admin
      .from("comptes_bancaires")
      .upsert(lignesC, { onConflict: "qonto_id" })
      .select("id, qonto_id, nom, banque, derniere_synchro_le")
    if (upCErr || !comptes) return json({ ok: false, error: "Enregistrement des comptes impossible." }, 500)

    // Comptes connus mais absents de la réponse de Qonto : jamais supprimés, signalés.
    const vus = new Set(lignesC.map((l) => l.qonto_id))
    await noterErreur(
      (connus || []).filter((c) => !vus.has(c.qonto_id)).map((c) => c.id),
      "Compte absent de la réponse de Qonto à ce passage (compte retiré ou accès modifié).",
    )

    // ── 2. Mouvements, compte par compte ──────────────────────────────────────
    let arret429 = false
    const resultats: any[] = []
    for (const c of comptes) {
      let lecture: any
      if (arret429) {
        lecture = { complet: false, message: messageNonLu429(), lus: 0, ecrits: 0 }
      } else if (Date.now() - t0 > DUREE_MAX_MS) {
        lecture = { complet: false, message: "Non lu à ce passage : durée maximale atteinte. Reprise automatique au passage suivant.", lus: 0, ecrits: 0 }
      } else {
        const depuis = debutLecture(c.derniere_synchro_le)
        let page = 1, pages = 0, lus = 0, ecrits = 0
        lecture = null
        while (lecture === null) {
          const maintenant = new Date().toISOString()
          const r = await qontoGet(cheminTransactions({ compteId: c.qonto_id, iban: null, depuis, page }), auth, secrets)
          if (!r.ok) {
            if (r.statut === 429) arret429 = true
            lecture = { complet: false, message: r.message, statut: r.statut, lus, ecrits }
            break
          }
          const liste = Array.isArray(r.data?.transactions) ? r.data.transactions : null
          if (!liste) {
            lecture = { complet: false, message: "Réponse de Qonto sans liste de mouvements : format inattendu.", lus, ecrits }
            break
          }
          lus += liste.length
          pages++
          const { lignes, erreurs } = lignesPage(liste, c.id, maintenant)
          if (lignes.length) {
            const { error } = await admin.from("transactions_bancaires").upsert(lignes, { onConflict: "qonto_transaction_id" })
            if (error) {
              lecture = { complet: false, message: `Enregistrement des mouvements impossible : ${nettoyerMessage(error.message, secrets)}`, lus, ecrits }
              break
            }
            ecrits += lignes.length
          }
          if (erreurs.length) {
            lecture = { complet: false, message: `${erreurs.length} mouvement(s) illisible(s) : ${erreurs[0]}`, lus, ecrits }
            break
          }
          const suivante = pageSuivante(r.data?.meta, page)
          if (suivante === null) { lecture = { complet: true, lus, ecrits }; break }
          if (pages >= PAGES_MAX_SYNCHRO) {
            lecture = { complet: false, message: `Lecture incomplète : arrêtée à ${PAGES_MAX_SYNCHRO * PAR_PAGE} mouvements.`, lus, ecrits }
            break
          }
          page = suivante
        }
      }
      await admin.from("comptes_bancaires").update(bilanCompte(lecture, new Date().toISOString())).eq("id", c.id)
      resultats.push({ compte: c.nom, banque: c.banque, complet: lecture.complet === true, lus: lecture.lus || 0, ecrits: lecture.ecrits || 0, erreur: lecture.complet ? null : lecture.message })
    }

    const resume = resumeSynchro(resultats)
    console.log(`[qonto-synchro] ${appelePar.startsWith("admin") ? "admin" : "cron"} comptes=${resume.comptes} complets=${resume.complets} erreurs=${resume.en_erreur} lus=${resume.mouvements_lus} écrits=${resume.mouvements_ecrits} (${Date.now() - t0} ms)`)
    return json({ ok: resume.en_erreur === 0, arret_429: arret429, comptes_ecartes: ecartes.length, resume, comptes: resultats })
  } catch (err) {
    return json({ ok: false, error: nettoyerMessage((err as Error).message) || "Erreur inattendue." }, 500)
  } finally {
    await admin
      .from("qonto_synchro_verrou")
      .update({ pris_le: null, libere_le: new Date().toISOString() })
      .eq("id", 1)
      .eq("pris_le", debutPassage)
  }
})
