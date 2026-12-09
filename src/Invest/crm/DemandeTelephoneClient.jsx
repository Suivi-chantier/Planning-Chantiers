// src/Invest/crm/DemandeTelephoneClient.jsx — Nouveau téléphone donné par le client dans son espace, à vérifier.
//
// Le client ne modifie jamais sa fiche lui-même : le numéro qu'il saisit dans le portail arrive ici « à vérifier »
// (table d'attente invest_portail_reponses, section « telephone »). Le conseiller compare l'ancien et le nouveau
// numéro, puis accepte (le téléphone de la fiche change) ou refuse (motif facultatif, montré au client).
// Les deux passent par la fonction de base invest_traiter_telephone_portail, qui vérifie les droits de l'appelant
// (migration 20261209180000). Chargement fait par FicheClientV2 : ce composant affiche et agit.
// `demandes` : tableau des demandes en attente, ou null si la lecture a échoué (jamais affiché comme « aucune »).
import React, { useState } from "react";
import { supabase } from "../../supabase";
import { Carte, Discret, ROUGE, dateFr } from "./ui";

export default function DemandeTelephoneClient({ T, demandes, telephoneActuel, onTraite }) {
  const [occupe, setOccupe] = useState(null);
  const [erreur, setErreur] = useState("");

  if (demandes === null) {
    return <Carte T={T} style={{ marginBottom: 14 }}><Discret T={T} style={{ color: ROUGE }}>Changement de téléphone demandé par le client : lecture impossible pour le moment. Rechargez la fiche ou réessayez plus tard.</Discret></Carte>;
  }
  if (!Array.isArray(demandes) || demandes.length === 0) return null;

  const traiter = async (d, accepter) => {
    let note = null;
    if (!accepter) {
      const saisie = window.prompt("Motif du refus, montré au client (facultatif) :", "");
      if (saisie === null) return;
      note = saisie.trim() || null;
    }
    setOccupe(d.id); setErreur("");
    const r = await supabase.rpc("invest_traiter_telephone_portail", { p_reponse_id: d.id, p_accepter: accepter, p_note: note });
    setOccupe(null);
    if (r.error) {
      setErreur(r.error.code === "42501" ? "Traitement refusé : vos droits ne permettent pas de modifier ce client."
        : r.error.code === "P0002" ? "Cette demande a déjà été traitée ou remplacée par le client. La fiche est rechargée."
        : `Traitement impossible : ${r.error.message}`);
      if (r.error.code === "P0002" && typeof onTraite === "function") onTraite();
      return;
    }
    if (typeof onTraite === "function") onTraite();
  };

  return (
    <Carte T={T} style={{ marginBottom: 14, border: "2px solid #d97706" }}>
      <div style={{ fontWeight: 900, color: T.text, marginBottom: 4 }}>Le client a donné un nouveau numéro de téléphone</div>
      <Discret T={T} style={{ marginBottom: 8 }}>Saisi dans son espace client. La fiche garde l'ancien numéro tant que vous n'avez pas accepté.</Discret>
      {erreur && <div role="alert" style={{ color: ROUGE, marginBottom: 8 }}>{erreur}</div>}
      {demandes.map((d) => (
        <div key={d.id} style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          <div>Ancien : <b>{String(telephoneActuel || "").trim() || "non renseigné"}</b></div>
          <div>Nouveau : <b>{String(d.donnees?.telephone || "").trim() || "—"}</b></div>
          <Discret T={T}>envoyé le {dateFr(d.soumis_le)}</Discret>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={occupe === d.id} onClick={() => traiter(d, true)}>Accepter</button>
            <button className="inv-btn inv-btn-sm" disabled={occupe === d.id} onClick={() => traiter(d, false)}>Refuser</button>
          </div>
        </div>
      ))}
    </Carte>
  );
}
