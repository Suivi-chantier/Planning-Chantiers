// src/Invest/crm/CrmProspectsProspection.jsx — les prospects saisis dans la page
// Prospection restent consultables depuis le CRM Clients (lecture seule, sans
// copie) : une personne n'existe qu'à un seul endroit. Règles : prospectsUnifies.mjs.
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { prospectsPourCrm } from "../prospectsUnifies.mjs";
import { Discret } from "./ui";

export default function CrmProspectsProspection({ T, clients, onOuvrir }) {
  const [lignes, setLignes] = useState(null);   // null = pas encore chargé
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    let vivant = true;
    supabase.from("invest_prospects")
      .select("id,nom,prenom,societe,email,telephone,statut,responsable,converted_client_id,is_deleted,prochaine_action,date_prochaine_action")
      .eq("is_deleted", false)
      .then(({ data, error }) => {
        if (!vivant) return;
        if (error) { setErreur(error.message); setLignes([]); } else setLignes(data || []);
      });
    return () => { vivant = false; };
  }, []);

  const visibles = useMemo(() => prospectsPourCrm({ prospects: lignes || [], clients }), [lignes, clients]);

  if (lignes === null) return null;
  if (erreur) return <Discret T={T}>Les prospects de la page Prospection n'ont pas pu être chargés ({erreur}).</Discret>;
  if (!visibles.length) return null;

  return (
    <details style={{ marginBottom: 14, border: `1px solid ${T.border}`, borderRadius: 10, padding: "8px 12px" }}>
      <summary style={{ cursor: "pointer", fontWeight: 800, fontSize: 13, color: T.text }}>
        Prospects de la page Prospection ({visibles.length}) — pas encore clients
      </summary>
      <div style={{ marginTop: 8 }}>
        {visibles.map((p) => {
          const nom = `${p.prenom || ""} ${p.nom || ""}`.trim() || p.societe || p.email || "Sans nom";
          return (
            <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
              <span style={{ minWidth: 0, overflowWrap: "anywhere", color: T.text }}>
                <b>{nom}</b>
                <span style={{ color: T.textMuted }}> · {p.statut || "nouveau"}{p.responsable ? ` · ${p.responsable}` : ""}</span>
              </span>
              {onOuvrir && <button className="inv-btn inv-btn-sm" onClick={() => onOuvrir(p.id)}>Ouvrir dans Prospection</button>}
            </div>
          );
        })}
      </div>
    </details>
  );
}
