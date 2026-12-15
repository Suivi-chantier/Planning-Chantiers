// src/Invest/crm/FicheEnsemble.jsx — onglet « Suivi » : ÉTAT DU DOSSIER (tuiles) et commentaire général, sous la liste des missions.
// Projet simplification-crm, tâche 3 : « À faire maintenant », la prochaine action et l'activité récente sont passés dans la
// colonne de droite « À faire & activité » (FicheColonneActivite.jsx) ; les missions en cours ne sont plus affichées qu'une fois,
// dans FicheMissions. Plus aucun changement d'onglet : Patrimoine et Documents s'ouvrent dans un panneau latéral sur place
// (`onPanneau`), la tuile Missions fait défiler jusqu'à la liste des missions du même onglet (`onVoirMissions`).
// Aucune donnée n'est créée ici : tout vient de ficheOffres.mjs (lecture des données existantes).
import React, { useState } from "react";
import { supabase } from "../../supabase";
import CommentaireGeneral from "./CommentaireGeneral";
import { TuileChiffre } from "../styleRenovation.jsx";
import { SectionBloc, Pastille, Discret, dateFr, aujourdhuiIso, ROUGE, ORANGE, BLEU, VERT, GRIS } from "./ui";

export const COULEUR_PRIORITE = { Urgente: ROUGE, Haute: ORANGE, Normale: BLEU, Faible: GRIS };

/** Une action : titre, contexte, priorité, boutons selon sa source. « Demander » / « Compléter » ouvrent le panneau latéral sur
 *  place (`onPanneau`). `empile` : boutons sous le texte (colonne étroite de la fiche client). */
export function LigneAction({ T, a, enEvidence = false, empile = false, onOuvrirMission, onOuvrirEtude, onPanneau, onChange, onDefinir, onOuvrirEtape }) {
  const [reportOuvert, setReportOuvert] = useState(false);
  const [date, setDate] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");

  const ecrire = async (patch) => {
    setOccupe(true); setErreur("");
    const r = await supabase.from("invest_mission_actions").update(patch).eq("id", a.id).select("id");
    setOccupe(false);
    if (r.error) { setErreur(r.error.message); return; }
    if (!r.data?.length) { setErreur("Modification refusée : droits insuffisants."); return; }
    setReportOuvert(false); onChange();
  };
  const bouton = (code) => {
    if (code === "terminer") return <button key={code} className="inv-btn inv-btn-sm" disabled={occupe} onClick={() => ecrire({ status: "fait" })}>{enEvidence ? "C'est fait" : "Terminer"}</button>;
    if (code === "reporter") return <button key={code} className="inv-btn inv-btn-sm" disabled={occupe} onClick={() => setReportOuvert((v) => !v)}>Reporter</button>;
    if (code === "ouvrir") return <button key={code} className="inv-btn inv-btn-sm" onClick={() => onOuvrirMission(a.dossierId)}>Ouvrir</button>;
    if (code === "definir") return <button key={code} className="inv-btn inv-btn-blue inv-btn-sm" onClick={onDefinir}>Définir</button>;
    if (code === "ouvrir_etape") return <button key={code} className="inv-btn inv-btn-sm" onClick={onOuvrirEtape}>Ouvrir</button>;
    if (code === "ouvrir_etude") return <button key={code} className="inv-btn inv-btn-sm" onClick={onOuvrirEtude}>Ouvrir</button>;
    if (code === "demander") return <button key={code} className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => onPanneau?.("documents")}>Demander</button>;
    if (code === "completer") return <button key={code} className="inv-btn inv-btn-sm" onClick={() => onPanneau?.("patrimoine")}>Compléter</button>;
    return null;
  };
  return (
    <li style={{ padding: "8px 0", borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
      <div style={{ display: "grid", gridTemplateColumns: empile ? "auto minmax(0,1fr)" : "auto minmax(0,1fr) auto", gap: empile ? "6px 10px" : 12, alignItems: "center" }}>
        <Pastille couleur={COULEUR_PRIORITE[a.priorite]}>{a.priorite}</Pastille>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: enEvidence ? (empile ? 15.5 : 17) : 13.5, fontWeight: enEvidence ? 900 : 800, color: T.text, overflowWrap: "anywhere" }}>{a.titre}</div>
          <div style={{ fontSize: 11.5, color: a.retardJours ? ROUGE : T.textMuted, marginTop: 1, fontWeight: a.retardJours ? 800 : 500 }}>
            {[a.mission, a.echeance ? `Échéance ${dateFr(a.echeance)}${a.retardJours ? ` · ${a.retardJours} j de retard` : ""}` : "Sans échéance"].filter(Boolean).join(" · ")}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", gridColumn: empile ? "1 / -1" : undefined }}>{a.boutons.map(bouton)}</div>
      </div>
      {reportOuvert && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, justifyContent: "flex-end" }}>
          <label style={{ fontSize: 12, color: T.textSub }}>Nouvelle échéance <input type="date" className="inv-inp" value={date} min={aujourdhuiIso()} onChange={(e) => setDate(e.target.value)} /></label>
          <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={!date || occupe} onClick={() => ecrire({ due_date: date })}>Reporter</button>
        </div>
      )}
      {erreur && <Discret T={T} style={{ color: ROUGE, marginTop: 4 }}>{erreur}</Discret>}
    </li>
  );
}

const TON_DE = { [ROUGE]: "rouge", [ORANGE]: "orange", [BLEU]: "bleu", [VERT]: "vert", [GRIS]: "gris" };
function Tuile({ T, titre, valeur, detail, couleur, onClick }) {
  return <TuileChiffre T={T} libelle={titre} valeur={valeur} ton={TON_DE[couleur] || "bleu"} explication={detail} onClick={onClick} />;
}

export default function FicheEnsemble({ T, clientId, commentaire, etat, onPanneau, onVoirMissions, onChange }) {
  const portail = etat.portail === "actif" ? ["Actif", VERT] : etat.portail === "non_active" ? ["Non activé", ORANGE] : ["Non consultable", GRIS];
  return (
    <>
      <SectionBloc T={T} compact titre="État du dossier">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10 }}>
          <Tuile T={T} titre="Patrimoine" valeur={etat.patrimoine == null ? "Non renseigné" : `${etat.patrimoine} %`} couleur={etat.patrimoine == null || etat.patrimoine < 100 ? ORANGE : VERT} onClick={() => onPanneau("patrimoine")} />
          <Tuile T={T} titre="Documents" valeur={`${etat.documents.recus} / ${etat.documents.total}`} detail="pièces obligatoires reçues" couleur={etat.documents.recus < etat.documents.total ? ORANGE : VERT} onClick={() => onPanneau("documents")} />
          <Tuile T={T} titre="Portail client" valeur={portail[0]} couleur={portail[1]} />
          <Tuile T={T} titre="Missions" valeur={`${etat.missionsActives} active${etat.missionsActives > 1 ? "s" : ""}`} couleur={BLEU} onClick={onVoirMissions} />
        </div>
        {etat.anomalies.length > 0 && (
          <ul style={{ margin: "10px 0 0", padding: 0, listStyle: "none", display: "flex", gap: 6, flexWrap: "wrap" }}>
            {etat.anomalies.map((x) => <li key={x.code}><Pastille couleur={x.code === "retard" || x.code === "bloquee" || x.code.endsWith("_illisibles") ? ROUGE : ORANGE}>{x.libelle}</Pastille></li>)}
          </ul>
        )}
      </SectionBloc>

      <CommentaireGeneral T={T} clientId={clientId} valeur={commentaire} onEnregistre={onChange} />
    </>
  );
}
