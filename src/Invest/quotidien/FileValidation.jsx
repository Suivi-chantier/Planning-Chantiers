// src/Invest/quotidien/FileValidation.jsx — « Brouillons à valider » du quotidien immobilier (tâche 16 du projet
// portail-client-invest), en tête de la page « Actualités immobilières ». Lit les brouillons
// (invest_quotidien_articles, lecture : invest_peut_voir('actualites')) et enregistre une décision UNIQUEMENT par la
// fonction de base invest_quotidien_decider_article, qui applique la règle : loi, fiscalité, jurisprudence validées
// par Matthieu seul ; taux, conditions bancaires, marché par un conseiller (ou Matthieu). L'écran ne fait que griser
// les boutons d'après la même règle (peutDecider, module pur) : c'est la base qui décide. Rien n'est publié ici.
// Affichage : FileValidationEcran.jsx (aucun accès à la base).
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import FileValidationEcran from "./FileValidationEcran.jsx";
import { etatFileValidation, messageErreurDecision } from "./quotidienBrouillons.js";

const COLONNES = "id,edition,sujet,rubriques,valideur_requis,titre,chapo,corps,impact,mention,sources,alertes,statut,cree_le";

export default function FileValidation({ T, profil }) {
  const [lecture, setLecture] = useState(undefined);
  const [rev, setRev] = useState(0);
  const [enCours, setEnCours] = useState(null);
  const [retours, setRetours] = useState({});
  useEffect(() => {
    let actif = true;
    setLecture(undefined);
    Promise.resolve(supabase.from("invest_quotidien_articles").select(COLONNES).eq("statut", "brouillon")
      .order("edition", { ascending: false }).limit(60))
      .then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }))
      .then((r) => { if (actif) setLecture(r); });
    return () => { actif = false; };
  }, [rev]);
  const utilisateur = { email: profil?.email, role: profil?.role, peutVoirActualites: true };
  const etat = etatFileValidation(lecture, utilisateur);
  async function decider(id, decision, motif) {
    setEnCours(id);
    setRetours((r) => ({ ...r, [id]: null }));
    const { error } = await supabase.rpc("invest_quotidien_decider_article", { p_article: id, p_decision: decision, p_motif: motif || null });
    setEnCours(null);
    if (error) { setRetours((r) => ({ ...r, [id]: { ton: "erreur", texte: messageErreurDecision(error) } })); return; }
    setRetours((r) => ({ ...r, [id]: { ton: "ok", texte: decision === "valide" ? "Article validé." : "Article refusé." } }));
    setRev((x) => x + 1);
  }
  return <FileValidationEcran T={T} etat={etat} enCours={enCours} retours={retours} onDecider={decider} />;
}
