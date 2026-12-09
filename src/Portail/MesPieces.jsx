// src/Portail/MesPieces.jsx — CHARGEMENT de « Pièces à nous transmettre » : le client dépose les documents demandés par Profero.
// Aucun accès direct au stockage ni aux tables : tout passe par la fonction portail-depot-document (qui choisit le chemin,
// contrôle la taille et le type) et par la vue portail_depots. Le fichier déposé arrive « à vérifier » chez le conseiller.
// L'affichage est dans MesPiecesEcran.jsx (aucun appel à la base), réutilisable en lecture seule.
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";

const TAILLE_MAX = 10 * 1024 * 1024;

/** Dépôt d'un fichier en trois temps (préparer, envoyer, confirmer). Rend { ok } ou { ok: false, texte }. */
async function deposerFichier(fichier, pieceCle, libelle) {
  const echec = (texte) => ({ ok: false, texte });
  if (!fichier) return echec("Aucun fichier choisi.");
  if (fichier.size > TAILLE_MAX) return echec("Fichier trop volumineux (10 Mo au maximum).");
  const prep = await supabase.functions.invoke("portail-depot-document", { body: { action: "preparer", nomFichier: fichier.name, taille: fichier.size, mime: fichier.type, pieceCle, libelle } });
  if (prep.error || !prep.data?.ok) return echec(prep.data?.error || "Dépôt impossible pour le moment. Réessayez ou contactez votre conseiller.");
  const { depotId, chemin, token } = prep.data;
  const envoi = await supabase.storage.from("invest-documents").uploadToSignedUrl(chemin, token, fichier, { contentType: fichier.type });
  if (envoi.error) return echec("Le fichier n'a pas pu être envoyé. Réessayez.");
  const conf = await supabase.functions.invoke("portail-depot-document", { body: { action: "confirmer", depotId } });
  if (conf.error || !conf.data?.ok) return echec(conf.data?.error || "Le fichier n'a pas pu être vérifié. Réessayez.");
  return { ok: true };
}

/** Pièces demandées, dépôts du client et action de dépôt, pour MesPiecesEcran. */
export function useMesPieces() {
  const [pieces, setPieces] = useState({ etat: "chargement" });   // { etat: chargement | pret | erreur, demandees, depots }

  const charger = useCallback(async () => {
    const [p, d] = await Promise.all([
      supabase.rpc("portail_pieces_demandees"),
      supabase.from("portail_depots").select("id,piece_cle,libelle,nom_fichier,taille,statut,depose_le,motif").order("depose_le", { ascending: false }),
    ]);
    if (p.error || d.error) { setPieces({ etat: "erreur" }); return; }
    setPieces({ etat: "pret", demandees: Array.isArray(p.data) ? p.data : [], depots: d.data || [] });
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const actions = useMemo(() => ({ deposer: deposerFichier, rechargerPieces: charger }), [charger]);
  return { pieces, actions };
}
