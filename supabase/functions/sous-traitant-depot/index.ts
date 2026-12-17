// Edge Function : sous-traitant-depot (espace sous-traitant : photos, factures, documents).
// Projet « Chantiers sous-traités », tâche 13. Même modèle que portail-depot-document.
//
// DEUX TEMPS (le fichier ne transite pas par la fonction) :
//   action "preparer"  : la BASE, appelée avec le jeton du sous-traitant (sous_traitant_preparer_depot),
//                        vérifie qu'il est un sous-traitant actif, que le chantier est le sien, le format et la
//                        taille, enregistre le dépôt « en attente du fichier » et CHOISIT le chemin. La fonction
//                        renvoie une adresse de dépôt à usage unique vers ce chemin seulement.
//   action "confirmer" : relit le fichier déposé, contrôle sa taille et ses premiers octets, calcule son
//                        empreinte, puis appelle sous_traitant_confirmer_depot (réservée au serveur). Non
//                        conforme → dépôt annulé et fichier SUPPRIMÉ. Facture conforme → liste « À attribuer ».
//
// L'ORDRE EST LA SÉCURITÉ :
//   1. OPTIONS / méthode POST seulement
//   2. jeton présent et valide (auth.getUser)
//   3. "preparer" : identité, chantier et chemin décidés par la base avec le jeton de l'appelant ;
//      jamais un chemin ni un fournisseur lus dans le corps de la requête
//   4. "confirmer" : le dépôt doit appartenir à l'identité du jeton (relu par la base)
//   5. SEULEMENT ICI le service_role agit : adresse de dépôt, lecture / suppression du fichier, confirmation.
//   6. facture reçue → notification des administrateurs (notification.ts → send-push, mode serveur),
//      après la confirmation, jamais bloquante.
//   7. "contrat_url" (tâche 4 de espace-sous-traitant-suite) : la BASE, appelée avec le jeton du
//      sous-traitant (sous_traitant_contrat_chantier), dit si le chantier est le sien et rend le
//      chemin du contrat ; le chemin est revérifié (dossier du contrat de CE chantier), puis
//      SEULEMENT ICI le service_role signe une adresse de lecture de 5 minutes vers ce seul fichier.
//   Aucun bucket ni aucune table n'est ouvert au sous-traitant.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  lireDemande, controlerFichier, empreinteSha256, estUuid, MESSAGES_CONFIRMATION,
  lireChantierContrat, cheminContratValide, BUCKET_CONTRAT, DUREE_URL_CONTRAT,
} from "./regles.mjs";
import { doitNotifier } from "./notificationFacture.mjs";
import { notifierFactureRecue } from "./notification.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corps: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "Méthode non autorisée." }, 405);

  const authorization = req.headers.get("Authorization") || "";
  const m = authorization.match(/^Bearer\s+(.+)$/i);
  if (!m) return json({ ok: false, error: "Connexion requise." }, 401);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const clePublique = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const cleService = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !clePublique || !cleService) return json({ ok: false, error: "Configuration serveur incomplète." }, 500);

  const sbUtilisateur = createClient(url, clePublique, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eAuth } = await sbUtilisateur.auth.getUser(m[1]);
  if (eAuth || !u?.user) return json({ ok: false, error: "Connexion requise." }, 401);

  let corps: Record<string, unknown> = {};
  try { corps = await req.json(); } catch { return json({ ok: false, error: "Requête invalide." }, 400); }
  const action = String(corps?.action || "");
  const sbService = createClient(url, cleService, { auth: { persistSession: false, autoRefreshToken: false } });

  if (action === "preparer") {
    const d = lireDemande(corps);
    if (!d.ok) return json({ ok: false, error: d.motif }, 400);
    // 3. La base décide (identité, chantier, format, chemin) avec le jeton de l'appelant.
    const { data: prep, error: ePrep } = await sbUtilisateur.rpc("sous_traitant_preparer_depot", d.params);
    if (ePrep) {
      if (ePrep.code === "42501") return json({ ok: false, code: "acces_refuse", error: "Accès non autorisé." }, 403);
      return json({ ok: false, code: "indisponible", error: "Envoi impossible pour le moment." }, 503);
    }
    if (!prep?.ok) return json({ ok: false, code: String(prep?.code || "refuse") }, 400);

    const { data: signe, error: eSign } = await sbService.storage.from(String(prep.bucket)).createSignedUploadUrl(String(prep.chemin));
    if (eSign || !signe?.token) {
      await sbService.rpc("sous_traitant_confirmer_depot", {
        p_depot_id: prep.depot_id, p_auth_user_id: u.user.id, p_conforme: false,
        p_motif: "Adresse de dépôt non créée", p_taille: null, p_empreinte: null,
      });
      return json({ ok: false, code: "indisponible", error: "Envoi impossible pour le moment." }, 500);
    }
    return json({ ok: true, depotId: prep.depot_id, bucket: prep.bucket, chemin: signe.path ?? prep.chemin, token: signe.token });
  }

  if (action === "confirmer") {
    const depotId = String(corps.depotId || "");
    if (!estUuid(depotId)) return json({ ok: false, error: "Envoi invalide." }, 400);
    // 4. Le dépôt de CETTE identité, encore en attente du fichier.
    const { data: depot } = await sbService.from("sous_traitant_depots")
      .select("id, bucket, chemin, nom_fichier, nature")
      .eq("id", depotId).eq("auth_user_id", u.user.id).eq("statut", "en_attente_fichier").maybeSingle();
    if (!depot) return json({ ok: false, code: "depot_introuvable", error: MESSAGES_CONFIRMATION.depot_introuvable }, 404);

    const { data: fichier, error: eDl } = await sbService.storage.from(depot.bucket).download(depot.chemin);
    if (eDl || !fichier) return json({ ok: false, code: "fichier_absent", error: "Le fichier n'est pas arrivé. Réessayez." }, 404);
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const controle = controlerFichier({ octets, nomFichier: depot.nom_fichier, nature: depot.nature });
    const empreinte = controle.conforme ? await empreinteSha256(octets) : null;

    const { data: conf, error: eConf } = await sbService.rpc("sous_traitant_confirmer_depot", {
      p_depot_id: depot.id, p_auth_user_id: u.user.id, p_conforme: controle.conforme,
      p_motif: controle.motif, p_taille: octets.length, p_empreinte: empreinte,
    });
    if (eConf) return json({ ok: false, code: "indisponible", error: "Envoi impossible pour le moment. Réessayez." }, 500);
    if (conf?.supprimer_fichier) await sbService.storage.from(depot.bucket).remove([depot.chemin]);
    if (!conf?.ok) {
      const code = String(conf?.code || "refuse");
      return json({ ok: false, code, error: MESSAGES_CONFIRMATION[code as keyof typeof MESSAGES_CONFIRMATION] || "Envoi refusé." }, 422);
    }
    // 6. Facture entrée dans « À attribuer » : les administrateurs sont prévenus (tâche 3 de
    //    espace-sous-traitant-suite). Jamais bloquant : notifierFactureRecue ne lève pas, et la
    //    réponse au sous-traitant n'attend pas l'envoi quand l'environnement le permet.
    if (doitNotifier({ confirmation: conf, nature: depot.nature })) {
      const envoi = notifierFactureRecue(sbService, url, cleService, depot.id);
      const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
      if (typeof runtime?.waitUntil === "function") runtime.waitUntil(envoi);
      else await envoi;
    }
    return json({ ok: true, code: "recu", depotId: depot.id, nature: depot.nature });
  }

  if (action === "contrat_url") {
    const chantierId = lireChantierContrat(corps);
    if (!chantierId) return json({ ok: false, code: "chantier_introuvable", error: "Chantier inconnu." }, 400);
    // 7. La base décide avec le jeton de l'appelant : son chantier, son contrat, son chemin.
    const { data: contrat, error: eContrat } = await sbUtilisateur.rpc("sous_traitant_contrat_chantier", { p_chantier_id: chantierId });
    if (eContrat) {
      if (eContrat.code === "42501") return json({ ok: false, code: "acces_refuse", error: "Accès non autorisé." }, 403);
      return json({ ok: false, code: "indisponible", error: "Contrat indisponible pour le moment." }, 503);
    }
    if (!contrat) return json({ ok: false, code: "chantier_introuvable", error: "Ce chantier ne vous est pas confié." }, 404);
    if (!contrat.disponible) return json({ ok: false, code: String(contrat.etat || "absent") }, 404);
    const chemin = String(contrat.chemin || "");
    if (!cheminContratValide(chantierId, chemin)) return json({ ok: false, code: "a_verifier_par_profero" }, 404);
    const { data: signe, error: eSign } = await sbService.storage.from(BUCKET_CONTRAT).createSignedUrl(chemin, DUREE_URL_CONTRAT);
    if (eSign || !signe?.signedUrl) return json({ ok: false, code: "fichier_absent", error: "Le contrat n'a pas pu être ouvert." }, 404);
    return json({ ok: true, url: signe.signedUrl, expireDans: DUREE_URL_CONTRAT });
  }

  return json({ ok: false, error: "Action inconnue." }, 400);
});
