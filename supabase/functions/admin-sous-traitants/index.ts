import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { decisionAppelant, extraireJeton } from "../admin-users/autorisation.mjs"
import {
  ACTIONS_SOUS_TRAITANTS, validerCreation, decisionFiche, decisionAdresse, planCreationCompte,
} from "./regles.mjs"

// ─────────────────────────────────────────────────────────────────────────────
// admin-sous-traitants
// Accès des sous-traitants (projet « Chantiers sous-traités », tâche 11),
// depuis Réglages > Personnes & accès > Accès sous-traitants.
//
// Décision de François (12/12/2026) : un sous-traitant n'a JAMAIS de fiche
// dans `utilisateurs`. Cette fonction ne fait que LIRE `utilisateurs` (droit de
// l'appelant, adresse déjà prise) ; elle n'y écrit jamais.
//
// Actions (POST JSON, réservé aux utilisateurs role=admin actifs — même
// contrôle que admin-users, via admin-users/autorisation.mjs) :
//   { action: "lister" }
//       → pour chaque ligne de sous_traitant_comptes : adresse de connexion,
//         invitation, dernière connexion (lues dans Auth, inaccessibles au front).
//   { action: "creer", fournisseur_id, nom, mode, email?, identifiant?, password? }
//       mode "email_mdp"   : compte Auth avec mot de passe, adresse confirmée ;
//       mode "identifiant" : idem avec identifiant@profero.local ;
//       mode "lien_email"  : invitation Supabase (comme un collaborateur).
//       Puis ligne sous_traitant_comptes (actif). Si elle échoue, le compte
//       Auth créé est supprimé : jamais de compte orphelin.
//
// Désactiver / réactiver : l'onglet écrit directement sous_traitant_comptes.actif
// (policy admin de la table) ; le déclencheur de la base coupe les sessions.
// Nouveau mot de passe : action set_password de admin-users-local (existante).
//
// Ordre de la sécurité : jeton → admin actif → validation → fiche sous-traitant
// → adresse libre (collaborateur, client Invest, compte existant) → création.
//
// Secrets : SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY (injectés par Supabase).
// Absents → 500, jamais d'ouverture.
//
// Déploiement :
//   npx supabase functions deploy admin-sous-traitants --project-ref yooksnzhlffqgpzkcjhl
// (« Verify JWT » activé, voir supabase/config.toml)
// ─────────────────────────────────────────────────────────────────────────────

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)

  const url = Deno.env.get("SUPABASE_URL")
  const cle = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!url || !cle) return json({ error: "Configuration serveur incomplète." }, 500)

  const admin = createClient(url, cle, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  // Recherche d'un compte Auth par adresse (pas de recherche directe dans
  // l'API admin : pagination, comme admin-users-local ; quelques dizaines de comptes).
  const compteAuthParEmail = async (email: string) => {
    const cible = email.trim().toLowerCase()
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
      if (error) throw new Error("Lecture des comptes de connexion impossible : " + error.message)
      const trouve = data.users.find((u) => (u.email || "").toLowerCase() === cible)
      if (trouve) return trouve
      if (data.users.length < 200) return null
    }
    // Au-delà : on ne sait pas → refus plutôt que doublon.
    throw new Error("Trop de comptes de connexion pour vérifier l'adresse.")
  }

  try {
    // ── Appelant : admin actif uniquement ────────────────────────────────────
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

    const corps = await req.json().catch(() => ({}))
    const action = String(corps?.action || "")
    if (!ACTIONS_SOUS_TRAITANTS.includes(action)) return json({ error: "Action inconnue." }, 400)

    // ── lister : informations de connexion des comptes sous-traitants ────────
    if (action === "lister") {
      const { data: comptes, error } = await admin
        .from("sous_traitant_comptes")
        .select("id, auth_user_id")
      if (error) return json({ error: "Lecture des accès impossible : " + error.message }, 500)
      const connexions: Record<string, unknown> = {}
      for (const c of comptes || []) {
        const { data } = await admin.auth.admin.getUserById(c.auth_user_id)
        const u = data?.user
        connexions[c.id] = u
          ? { email: u.email || null, invited_at: u.invited_at || null, last_sign_in_at: u.last_sign_in_at || null }
          : null
      }
      return json({ ok: true, connexions })
    }

    // ── creer ────────────────────────────────────────────────────────────────
    const demande = validerCreation(corps)
    if (!demande.ok) return json({ error: demande.erreur }, demande.statut)

    const { data: fiche } = await admin
      .from("fournisseurs")
      .select("id, nom, est_sous_traitant")
      .eq("id", demande.fournisseurId)
      .maybeSingle()
    const ficheOk = decisionFiche(fiche)
    if (!ficheOk.ok) return json({ error: ficheOk.erreur }, ficheOk.statut)

    // Adresse déjà utilisée ? (lecture seule de utilisateurs et invest_clients)
    const { data: collab } = await admin
      .from("utilisateurs").select("id").ilike("email", demande.email).limit(1)
    const { data: client } = await admin
      .from("invest_clients").select("id").ilike("email", demande.email).limit(1)
    const existant = await compteAuthParEmail(demande.email)
    const adresse = decisionAdresse({
      mode: demande.mode,
      collaborateur: (collab?.length || 0) > 0,
      clientInvest: (client?.length || 0) > 0,
      compteExistant: !!existant,
    })
    if (!adresse.ok) return json({ error: adresse.erreur }, adresse.statut)

    // Compte de connexion (aucune ligne utilisateurs).
    const plan = planCreationCompte(demande)
    let userId = ""
    if (plan.methode === "invitation") {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(plan.email)
      if (error || !data?.user) return json({ error: "Invitation impossible : " + (error?.message || "réponse vide") }, 502)
      userId = data.user.id
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: plan.email, password: plan.password, email_confirm: true,
      })
      if (error || !data?.user) return json({ error: "Création du compte impossible : " + (error?.message || "réponse vide") }, 502)
      userId = data.user.id
    }

    // Rattachement à la fiche sous-traitant : c'est lui qui ouvre l'accès
    // (hook de connexion, étiquette client_invest).
    const { data: ligne, error: eLigne } = await admin
      .from("sous_traitant_comptes")
      .insert({
        auth_user_id: userId,
        fournisseur_id: demande.fournisseurId,
        nom: demande.nom,
        actif: true,
        cree_par: appelant?.email?.toLowerCase() || null,
      })
      .select("id")
      .single()
    if (eLigne) {
      await admin.auth.admin.deleteUser(userId) // pas de compte orphelin
      return json({ error: "Accès non enregistré (compte annulé) : " + eLigne.message }, 500)
    }

    return json({ ok: true, id: ligne.id, mode: demande.mode, email: demande.email, identifiant: demande.identifiant })
  } catch (err) {
    return json({ error: (err as Error).message }, 500)
  }
})
