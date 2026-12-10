// Edge Function : portail-proposition-photos (Portail client Invest, tâche 9b).
// Délivre des liens temporaires (30 minutes) vers les photos PRÉSENTABLES d'une
// proposition reçue par le client connecté. Lecture seule.
//
// L'ORDRE EST LA SÉCURITÉ :
//   1. OPTIONS / méthode POST seulement
//   2. jeton Authorization présent et valide (auth.getUser)
//   3. le droit est demandé À LA BASE avec le jeton de l'appelant :
//      portail_photos_proposition(envoi) n'accepte que le client propriétaire d'un
//      envoi actif (ou un administrateur, pour l'aperçu « Voir comme le client »)
//      et ne rend qu'un NOMBRE, jamais un chemin.
//   4. SEULEMENT ICI le service_role lit les chemins (invest_envoi_photos_chemins :
//      photos figées dans la version validée, de cette opportunité, au plus 20,
//      seulement si le point « Aucune photo ne permet de retrouver l'adresse » est
//      coché) et signe les liens. Les chemins ne sont jamais renvoyés.
// Même règle que la page publique /o/:jeton (api/_lib/opportunitePublique.js).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const TTL_SECONDES = 1800;
const MAX_PHOTOS = 20;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (corps: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { ...cors, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  let envoiId = "";
  try { envoiId = String((await req.json())?.envoiId || ""); } catch { /* corps invalide */ }
  if (!UUID.test(envoiId)) return json({ ok: false, error: "Proposition invalide." }, 400);

  // 3. Droit : la base vérifie, avec le jeton du client, que l'envoi est le sien et actif.
  const { data: nombre, error: eDroit } = await sbUtilisateur.rpc("portail_photos_proposition", { p_envoi_id: envoiId });
  if (eDroit) return json({ ok: false, error: "Proposition introuvable." }, 404);
  if (!nombre) return json({ ok: true, photos: [] });

  // 4. Seulement maintenant : les chemins et les signatures, côté serveur.
  const sbService = createClient(url, cleService, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: chemins, error: eChemins } = await sbService.rpc("invest_envoi_photos_chemins", { p_envoi_id: envoiId });
  if (eChemins || !Array.isArray(chemins)) return json({ ok: false, error: "Photos indisponibles." }, 500);
  const liste = chemins.filter((c): c is string => typeof c === "string").slice(0, MAX_PHOTOS);
  if (!liste.length) return json({ ok: true, photos: [] });

  const { data: signes, error: eSign } = await sbService.storage.from("invest-opportunites").createSignedUrls(liste, TTL_SECONDES);
  if (eSign || !Array.isArray(signes)) return json({ ok: false, error: "Photos indisponibles." }, 500);
  // Ordre des photos figées ; la première est la photo principale. Jamais de chemin dans la réponse.
  const photos = signes
    .map((s, i) => ({ url: s?.signedUrl || "", principale: i === 0 }))
    .filter((p) => p.url);
  return json({ ok: true, photos, expireDansSecondes: TTL_SECONDES });
});
