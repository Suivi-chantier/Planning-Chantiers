// src/Invest/dossiers/ActeSigne.jsx — « Acte signé le JJ/MM/AAAA » + lien vers l'acte, sur la fiche dossier
// (projet issue-projet-client, tâche 3). Source unique : la ligne de document « Acte authentique » de la mission
// (invest_dossier_pieces), libellé calculé par signatureNotaire.mjs (acteSigneVue). Lien signé de courte durée,
// comme l'onglet Documents. Rien n'est affiché tant qu'aucun acte n'est rangé ; lecture impossible = dite.
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { acteSigneVue, CATEGORIE_ACTE } from "./signatureNotaire";

export const BUCKET = "invest-documents";

export default function ActeSigne({ T, dossierId, version = 0, style = null }) {
  const [etat, setEtat] = useState({ vue: null, erreur: "" });
  const [erreurLien, setErreurLien] = useState("");

  useEffect(() => {
    let actif = true;
    if (!dossierId) return undefined;
    supabase.from("invest_dossier_pieces").select("categorie,libelle,chemin,nom_fichier,recu_le")
      .eq("dossier_id", dossierId).eq("categorie", CATEGORIE_ACTE)
      .then(({ data, error }) => { if (actif) setEtat({ vue: error ? null : acteSigneVue(data || []), erreur: error ? error.message : "" }); });
    return () => { actif = false; };
  }, [dossierId, version]);

  const ouvrir = async () => {
    setErreurLien("");
    const r = await supabase.storage.from(BUCKET).createSignedUrl(etat.vue.chemin, 300);
    if (r.error || !r.data?.signedUrl) { setErreurLien("Impossible de générer le lien vers l'acte."); return; }
    window.open(r.data.signedUrl, "_blank");
  };

  if (etat.erreur) return <div data-acte-signe="illisible" style={{ fontSize: 12, color: "#be123c", ...style }}>Acte signé : lecture impossible ({etat.erreur}).</div>;
  if (!etat.vue) return null;
  return (
    <div data-acte-signe="oui" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", minWidth: 0, fontSize: 12.5, color: "#14532d",
      background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "6px 10px", overflowWrap: "anywhere", ...style }}>
      <b>{etat.vue.libelle}</b>
      <button type="button" onClick={ouvrir} title="Ouvrir l'acte authentique" style={{ border: 0, background: "none", cursor: "pointer", color: T.accent, fontWeight: 800, fontSize: 12.5, padding: 0, minWidth: 0, overflowWrap: "anywhere", textAlign: "left" }}>
        ⬇ {etat.vue.nomFichier}
      </button>
      {etat.vue.nombre > 1 && <span style={{ color: T.textMuted }}>({etat.vue.nombre} actes rangés dans les documents)</span>}
      {erreurLien && <span style={{ color: "#be123c" }}>{erreurLien}</span>}
    </div>
  );
}
