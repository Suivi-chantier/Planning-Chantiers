import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { traiterRequeteDevis, composerLotsOrdre, nettoyerMessage, CLE_FAMILLE_MULTI } from "./lib/progbatQuoteServeur.mjs"

// ─────────────────────────────────────────────────────────────────────────────
// progbat-quote
// Création d'UN devis BROUILLON ProGBat à partir d'un logement Profero
// (profero_projets) entièrement valide. Trois actions :
//   • prepare : reconstruction serveur du payload + contrôles + hash — aucun POST
//   • create  : reconstruction, contrôles, comparaison du hash confirmé,
//               réservation anti-doublon puis POST officiel
//   • status  : statut connu du devis pour le logement — aucune écriture externe
//
// Le navigateur n'envoie que { action, projectId, expectedPayloadHash, confirmed } :
// prix, quantités, coordonnées et identifiants sont TOUJOURS rechargés depuis
// Supabase et reconstruits ici avec le générateur partagé (lib/progbatQuotePayload.mjs,
// copie de src/Renovation, régénérée par scripts/sync-progbat-edge-lib.mjs).
// Toute la logique métier est dans lib/progbatQuoteServeur.mjs (pur, testé dans
// Node avec des doublures) ; ce fichier n'est que l'adaptateur Deno/Supabase/fetch.
//
// Endpoints ProGBat (OpenAPI officielle https://progbat.readme.io, serveur https://api.progbat.com/v2) :
//   GET  /company/taxes              scope tax-rates.read   taux de TVA → taxRateId
//   POST /company/quotes             scope quotes           création d'un brouillon (201 → QuoteResponse { id, code, … })
//   GET  /company/quotes/{quoteId}   scope quotes.read      relecture de vérification après un POST réussi (jamais de second POST)
//   GET  /company/library/structures/{structureId}  scope structures.read  existence de chaque ouvrage lié (elementId)
// Multi-ouvrages (profero_multi_ouvrages) :
//   GET  /company/library/structures?filter=…   recherche des ouvrages « MULTI-… » par code
//   GET  /company/structures/{id}/composition   relecture d'une composition (réutilisation / contrôle)
//   GET  /company/library/families              famille choisie dans les Réglages (action familles_multi)
//   POST /company/library/structures            création d'un ouvrage MULTI (action create seulement)
//   PUT  /company/library/structures/{id}/composition  composition de l'ouvrage MULTI qu'on vient de créer
//        (jamais sur un ouvrage existant : composition différente = nouvel ouvrage)
// La fonction ne finalise, n'envoie, n'accepte ni ne supprime jamais un devis.
//
// Secret : PROGBAT_PRIVATE_ACCESS_TOKEN (Authorization: Bearer) — jamais renvoyé,
// jamais journalisé. Journal autorisé : id Supabase de l'appelant, projectId,
// action, endpoint, code HTTP, identifiant du devis, statut interne, durée.
// Jamais de payload, de réponse brute ni de données personnelles.
//
// Accès : utilisateur Supabase authentifié, profil `utilisateurs` actif, rôle ≠ ouvrier.
// Table de suivi : progbat_quote_exports (sql/202609_progbat_quote_exports.sql),
// accessible uniquement au service_role.
// ─────────────────────────────────────────────────────────────────────────────

const PROGBAT_API = "https://api.progbat.com/v2"
const TIMEOUT_GET_MS = 10_000
const TIMEOUT_POST_MS = 25_000

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })

const messagePourStatus = (status: number, detail: string): string => {
  const suffix = detail ? ` (${detail})` : ""
  if (status === 400 || status === 422) return `ProGBat a rejeté le contenu du devis (${status}).` + suffix
  if (status === 401) return "Jeton ProGBat refusé (401) : jeton invalide, expiré ou révoqué." + suffix
  if (status === 403) return "Accès refusé par ProGBat (403) : le jeton n'a pas le scope requis." + suffix
  if (status === 404) return "Endpoint ProGBat introuvable (404) : l'API a peut-être changé." + suffix
  if (status === 429) return "ProGBat limite les appels (429) : réessayer dans quelques minutes." + suffix
  if (status >= 500) return `ProGBat indisponible (${status}) : erreur côté serveur ProGBat, réessayer plus tard.` + suffix
  return `Réponse inattendue de ProGBat (${status}).` + suffix
}

type Resultat =
  | { ok: true; status: number; data: unknown; range?: { end: number; count: number } | null }
  | { ok: false; status: number; message: string; timeout?: boolean; reseau?: boolean }

const parseRange = (h: string | null) => { const m = (h || "").match(/(\d+)\s*-\s*(\d+)\s*\/\s*(\d+)/); return m ? { end: Number(m[2]), count: Number(m[3]) } : null }

// Appel ProGBat avec délai maximal. Ne journalise ni en-têtes ni corps ; ne
// renvoie jamais le corps brut. `timeout` / `reseau` = issue INCONNUE côté ProGBat.
async function progbatFetch(method: "GET" | "POST" | "PUT", path: string, token: string, body?: unknown, timeoutMs = TIMEOUT_GET_MS): Promise<Resultat> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`${PROGBAT_API}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    })
    if (!res.ok) {
      let detail = ""
      try {
        const b = await res.json()
        detail = nettoyerMessage(b?.message ?? b?.error_description ?? b?.error ?? (Array.isArray(b?.errors) ? b.errors.map((e: unknown) => typeof e === "string" ? e : (e as Record<string, unknown>)?.message ?? "").join(" ; ") : ""))
      } catch { /* corps non JSON : ignoré */ }
      return { ok: false, status: res.status, message: messagePourStatus(res.status, detail) }
    }
    const data = await res.json().catch(() => null)
    return { ok: true, status: res.status, data, range: parseRange(res.headers.get("Range")) }
  } catch (err) {
    if ((err as Error)?.name === "AbortError") {
      return { ok: false, status: 0, message: `ProGBat n'a pas répondu en ${timeoutMs / 1000} s (délai dépassé).`, timeout: true }
    }
    return { ok: false, status: 0, message: "Connexion à ProGBat interrompue (réseau ou DNS).", reseau: true }
  } finally {
    clearTimeout(timer)
  }
}

// Liste paginée (limit/offset + en-tête Range), 80 pages au plus. Une page en
// erreur = erreur : jamais une liste partielle présentée comme complète.
async function progbatTout(path: string, token: string): Promise<{ ok: true; items: Record<string, unknown>[] } | { ok: false; status: number; message: string }> {
  const items: Record<string, unknown>[] = []
  const LIMITE = 50
  for (let page = 0; page < 80; page++) {
    const sep = path.includes("?") ? "&" : "?"
    const r = await progbatFetch("GET", `${path}${sep}limit=${LIMITE}&offset=${page * LIMITE}`, token)
    if (!r.ok) return { ok: false, status: r.status, message: r.message }
    const lot = Array.isArray(r.data) ? r.data as Record<string, unknown>[] : []
    items.push(...lot)
    if (r.range && r.range.end + 1 >= r.range.count) return { ok: true, items }
    if (!r.range && lot.length < LIMITE) return { ok: true, items }
  }
  return { ok: false, status: 0, message: "Liste ProGBat trop longue (plus de 80 pages) : lecture interrompue." }
}

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."))
  return Number.isFinite(n) ? n : null
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  const t0 = Date.now()
  try {
    // ── 1. Appelant ─────────────────────────────────────────────────────────
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    )
    const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")
    let appelant: { id: string; email: string; role: string | null; actif: boolean | null } | null = null
    if (jwt) {
      const { data: { user: caller }, error: callerErr } = await admin.auth.getUser(jwt)
      if (!callerErr && caller?.email) {
        const { data: profil } = await admin
          .from("utilisateurs")
          .select("role, actif")
          .eq("email", caller.email.toLowerCase())
          .maybeSingle()
        appelant = { id: caller.id, email: caller.email, role: profil?.role ?? null, actif: profil ? profil.actif !== false : false }
      }
    }

    // ── 2. Requête ──────────────────────────────────────────────────────────
    let requete: Record<string, unknown> = {}
    try { requete = await req.json() } catch { requete = {} }

    // ── 3. Secret ProGBat (jamais renvoyé ni journalisé) ────────────────────
    const token = Deno.env.get("PROGBAT_PRIVATE_ACCESS_TOKEN") || ""
    if (!token) {
      console.warn("[progbat-quote] secret PROGBAT_PRIVATE_ACCESS_TOKEN absent")
      return json({ ok: false, code: "secret_absent", error: "Secret PROGBAT_PRIVATE_ACCESS_TOKEN non configuré dans Supabase." }, 500)
    }

    // ── 4. Adaptateurs injectés dans la logique pure ────────────────────────
    const depot = {
      async chargerProjet(projectId: string) {
        const { data, error } = await admin.from("profero_projets").select("*").eq("id", projectId).maybeSingle()
        if (error) throw new Error("Lecture du projet impossible : " + nettoyerMessage(error.message))
        return data
      },
      // Avenant (tâche 6 avenants-en-branche) : chantier du chiffrage et, si c'est
      // un avenant, son chantier initial, les chantiers ProGBat reliés à celui-ci
      // et les devis ProGBat lus de ces chantiers (affaire). Lecture seule ;
      // règles dans lib/progbatAvenant.mjs.
      async chargerAvenant(projectId: string) {
        const { data: lien, error: el } = await admin.from("chantier_projets").select("chantier_id").eq("projet_id", projectId).maybeSingle()
        if (el) throw new Error("Lecture du rattachement du chiffrage impossible : " + nettoyerMessage(el.message))
        if (!lien?.chantier_id) return null
        const { data: chantier, error: ec } = await admin.from("chantiers").select("id, nom, chantier_parent_id, progbat_business_id, progbat_yard_id").eq("id", lien.chantier_id).maybeSingle()
        if (ec) throw new Error("Lecture du chantier impossible : " + nettoyerMessage(ec.message))
        const brut: unknown = chantier?.chantier_parent_id
        const parentId = typeof brut === "string" ? brut.trim() : ""
        if (!chantier || !parentId) return { chantier, avenant: null }
        const { data: parent, error: ep } = await admin.from("chantiers").select("id, nom, archive_le, chantier_parent_id, progbat_business_id, progbat_yard_id, progbat_business_code").eq("id", parentId).maybeSingle()
        if (ep) throw new Error("Lecture du chantier initial impossible : " + nettoyerMessage(ep.message))
        if (!parent) return { chantier, avenant: { parent: null, yards: [], devis: [] } }
        const { data: yards, error: ey } = await admin.from("chantier_progbat_yards").select("chantier_id, progbat_yard_id, progbat_yard_label").eq("chantier_id", parentId)
        if (ey) throw new Error("Lecture des chantiers ProGBat du chantier initial impossible : " + nettoyerMessage(ey.message))
        const idsYards = (yards || []).map((y: Record<string, unknown>) => y.progbat_yard_id).filter((v: unknown) => v != null)
        let devis: Record<string, unknown>[] = []
        if (idsYards.length) {
          const { data: ds, error: ed } = await admin.from("progbat_devis").select("progbat_yard_id, progbat_business_id, affaire_libelle").in("progbat_yard_id", idsYards)
          if (ed) throw new Error("Lecture des devis ProGBat du chantier initial impossible : " + nettoyerMessage(ed.message))
          devis = ds || []
        }
        return { chantier, avenant: { parent, yards: yards || [], devis } }
      },
      async chargerLignes(projectId: string) {
        const { data, error } = await admin.from("profero_ouvrages_selectionnes").select("*").eq("projet_id", projectId)
        if (error) throw new Error("Lecture des lignes impossible : " + nettoyerMessage(error.message))
        return data || []
      },
      async chargerLotsOrdre() {
        const [cfg, cats] = await Promise.all([
          admin.from("planning_config").select("value").eq("key", "lots_travaux").maybeSingle(),
          admin.from("profero_categories_ouvrages").select("nom, ordre").order("ordre"),
        ])
        const items = (cfg.data?.value as Record<string, unknown> | null)?.items
        return composerLotsOrdre(items, (cats.data || []).map((c: Record<string, unknown>) => c.nom))
      },
      async dernierExport(projectId: string) {
        const { data, error } = await admin.from("progbat_quote_exports").select("*").eq("project_id", projectId).order("started_at", { ascending: false }).limit(1).maybeSingle()
        if (error) throw new Error("Lecture du suivi ProGBat impossible : " + nettoyerMessage(error.message))
        return data
      },
      async reserverExport(ligne: Record<string, unknown>) {
        const { data, error } = await admin.from("progbat_quote_exports").insert(ligne).select("id").single()
        if (error) {
          if (error.code === "23505") return { ok: false, conflit: true }          // index unique partiel : réservation concurrente
          return { ok: false, erreur: error.message }
        }
        return { ok: true, id: data.id }
      },
      async majExport(id: string, patch: Record<string, unknown>) {
        const { error } = await admin.from("progbat_quote_exports").update(patch).eq("id", id)
        return error ? { ok: false, erreur: error.message } : { ok: true }
      },
      async majProjetDevis(projectId: string, patch: Record<string, unknown>) {
        const { error } = await admin.from("profero_projets").update(patch).eq("id", projectId)
        return error ? { ok: false, erreur: error.message } : { ok: true }
      },
      async chargerMultiOuvrages(projectId: string) {
        const { data, error } = await admin.from("profero_multi_ouvrages").select("*").eq("projet_id", projectId)
        if (error) throw new Error("Lecture des multi-ouvrages impossible : " + nettoyerMessage(error.message))
        return data || []
      },
      async chercherStructuresMulti(signature: string) {
        // Ouvrages MULTI déjà notés par Profero pour cette composition (tous chiffrages)
        const { data, error } = await admin.from("profero_multi_ouvrages").select("progbat_structure_id").eq("progbat_signature", signature).not("progbat_structure_id", "is", null)
        if (error) throw new Error("Lecture des ouvrages MULTI connus impossible : " + nettoyerMessage(error.message))
        return (data || []).map((r: Record<string, unknown>) => r.progbat_structure_id)
      },
      async lireFamilleMulti() {
        const { data } = await admin.from("planning_config").select("value").eq("key", CLE_FAMILLE_MULTI).maybeSingle()
        const v = (data?.value ?? null) as Record<string, unknown> | null
        return v && typeof v === "object" ? { id: v.id, label: v.label } : null
      },
      async majMultiStructure(multiId: string, patch: Record<string, unknown>) {
        const { error } = await admin.from("profero_multi_ouvrages").update(patch).eq("id", multiId)
        return error ? { ok: false, erreur: error.message } : { ok: true }
      },
      async chargerLiaisons(bibliothequeIds: string[]) {
        // Liaison ACTUELLE de chaque ouvrage Profero : c'est elle qui donne l'elementId.
        const { data, error } = await admin.from("bibliotheque_ratios").select("id, progbat_id").in("id", bibliothequeIds)
        if (error) throw new Error("Lecture des liaisons ProGBat impossible : " + nettoyerMessage(error.message))
        return data || []
      },
    }

    const progbat = {
      jetonPresent: true,
      async lireTaux() {
        const r = await progbatFetch("GET", "/company/taxes", token)
        if (!r.ok) return { ok: false, status: r.status, message: r.message }
        const liste = Array.isArray(r.data) ? r.data as Record<string, unknown>[] : []
        return {
          ok: true,
          taux: liste.map((t) => ({
            id: Number.isInteger(t.id) ? t.id : (typeof t.id === "string" && /^\d+$/.test(t.id) ? Number(t.id) : null),
            rate: num(t.rate),
            label: typeof t.label === "string" ? t.label : "",
            saleDefault: t.saleDefault === true,
          })).filter((t) => t.id != null && t.rate != null),
        }
      },
      async creerDevis(payload: unknown) {
        // Le SEUL appel d'écriture de cette fonction : un POST, jamais rejoué.
        return await progbatFetch("POST", "/company/quotes", token, payload, TIMEOUT_POST_MS)
      },
      async lireDevis(quoteId: number) {
        // Lecture de confirmation (GET officiel) ; son échec n'entraîne aucun nouveau POST.
        return await progbatFetch("GET", `/company/quotes/${encodeURIComponent(String(quoteId))}`, token)
      },
      async chercherStructuresParCode(base: string) {
        // Recherche filtrée par code ; si ProGBat refuse le filtre, lecture complète (codes comparés ensuite).
        const filtre = encodeURIComponent(JSON.stringify({ code: { $like: `${base}%` } }))
        let r = await progbatTout(`/company/library/structures?filter=${filtre}`, token)
        if (!r.ok && (r.status === 400 || r.status === 422)) r = await progbatTout("/company/library/structures", token)
        if (!r.ok) return { ok: false, status: r.status, message: r.message }
        return { ok: true, structures: r.items.map((s) => ({ id: s.id, code: typeof s.code === "string" ? s.code : "" })) }
      },
      async lireComposition(id: number) {
        const r = await progbatFetch("GET", `/company/structures/${encodeURIComponent(String(id))}/composition`, token)
        if (!r.ok) return { ok: false, status: r.status, message: r.message }
        return { ok: true, status: r.status, items: Array.isArray(r.data) ? r.data : [] }
      },
      async listerFamilles() {
        const r = await progbatTout("/company/library/families", token)
        if (!r.ok) return { ok: false, status: r.status, message: r.message }
        return { ok: true, familles: r.items.map((f) => ({ id: f.id, label: typeof f.label === "string" ? f.label : "", structureFamily: f.structureFamily })) }
      },
      async creerStructure(body: unknown) {
        // Création d'un ouvrage MULTI (jamais de modification d'un ouvrage existant).
        const r = await progbatFetch("POST", "/company/library/structures", token, body, TIMEOUT_POST_MS)
        if (!r.ok) return { ...r, incertain: !!(r.timeout || r.reseau || r.status >= 500) }
        return r
      },
      async poserComposition(id: number, body: unknown) {
        // Uniquement sur un ouvrage MULTI créé à l'instant par cette fonction.
        return await progbatFetch("PUT", `/company/library/structures/${encodeURIComponent(String(id))}/composition`, token, body, TIMEOUT_POST_MS)
      },
      async verifierStructures(ids: number[]) {
        // Existence de chaque structure liée : 200 = existe, 404 = introuvable ; toute autre
        // réponse rend la vérification impossible (aucune création). Lecture seule, 4 appels en parallèle au plus.
        const existants: number[] = []
        const introuvables: number[] = []
        const file = [...new Set(ids)]
        let echec: { status: number; message: string } | null = null
        const worker = async () => {
          while (file.length && !echec) {
            const id = file.shift() as number
            const r = await progbatFetch("GET", `/company/library/structures/${encodeURIComponent(String(id))}`, token)
            if (r.ok) existants.push(id)
            else if (r.status === 404) introuvables.push(id)
            else echec = { status: r.status, message: r.message }
          }
        }
        await Promise.all([worker(), worker(), worker(), worker()])
        if (echec) return { ok: false, status: echec.status, message: echec.message }
        return { ok: true, existants, introuvables }
      },
    }

    // ── 5. Logique pure ─────────────────────────────────────────────────────
    const res = await traiterRequeteDevis(requete, { appelant, depot, progbat, maintenant: new Date() })
    const j = (res as { journal?: Record<string, unknown> }).journal
    console.log(`[progbat-quote] appelant=${appelant?.id ?? "anonyme"} ${JSON.stringify(j ?? { action: requete.action, http: res.http })} (${Date.now() - t0} ms)`)
    return json(res.body, res.http)
  } catch (err) {
    console.error(`[progbat-quote] erreur interne : ${nettoyerMessage((err as Error)?.message)}`)
    return json({ ok: false, code: "erreur_interne", error: "Erreur interne : " + nettoyerMessage((err as Error)?.message) }, 500)
  }
})
