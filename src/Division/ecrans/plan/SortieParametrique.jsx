// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — sortie paramétrique du niveau (préparation 3D, aucun
// rendu) : produite par le moteur (analyserPlan → sortieParametrique, comme
// Profero Plan), résumée ici et téléchargeable en JSON (« Modèle paramétrique
// du niveau » de l'espace Exports de l'original). Les valeurs inconnues
// restent nulles et sont listées.
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { Download } from "lucide-react";
import { Icon } from "../../../ui";
import { contenuParametrique, nomFichierParametrique, resumeParametrique } from "../../niveaux/niveaux.js";
import { afficherMetres } from "../saisieNiveau.js";
import DetailsTechniques from "../DetailsTechniques.jsx";

function telecharger(nom, texte) {
  const url = URL.createObjectURL(new Blob([texte], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SortieParametrique({ T, s, parametrique, libelleNiveau }) {
  const r = resumeParametrique(parametrique);
  if (!r) return <div style={s.inconnu}>Sortie paramétrique inconnue (analyse indisponible).</div>;
  const val = (v) => afficherMetres(v) ?? <span style={s.inconnu}>inconnue</span>;
  const ligne = (k, v, attr) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "2px 0" }} {...attr}><span style={{ color: T.textSub }}>{k}</span><span>{v}</span></div>
  );
  return (
    <div data-plan-v2-parametrique={r.inconnues} style={{ fontSize: 12.5 }}>
      <div style={{ fontWeight: 800, fontSize: 13.5 }}>Modèle paramétrique du niveau</div>
      <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 4 }}>Préparation 3D : murs, ouvertures, pièces, altitudes ; aucun rendu 3D.</div>
      {ligne("Altitude Z du plancher", val(r.niveau.altitude))}
      {ligne("Épaisseur de plancher", val(r.niveau.plancher))}
      {ligne("Hauteur sous plafond", val(r.niveau.hsp))}
      {ligne("Murs", r.murs)}
      {ligne("Ouvertures", r.ouvertures)}
      {ligne("Pièces (dont volume connu)", `${r.pieces} (${r.piecesAvecVolume})`)}
      {ligne("Escaliers et trémies", r.liaisons)}
      {ligne("Rampants", r.rampants)}
      {ligne(<b>Dimensions inconnues</b>, <b data-plan-v2-inconnues={r.inconnues}>{r.inconnues}</b>)}
      {r.inconnuesParChamp.length > 0 && (
        <ul style={{ margin: "2px 0 0 18px", padding: 0, color: T.textSub }}>
          {r.inconnuesParChamp.map((u) => <li key={`${u.niveau}${u.champ}`}>{u.niveau ? `niveau : ${u.libelle}` : `${u.libelle} : ${u.nombre} élément(s)`}</li>)}
        </ul>
      )}
      <DetailsTechniques T={T}><div>Version du format : {r.version}</div></DetailsTechniques>
      <button onClick={() => telecharger(nomFichierParametrique(libelleNiveau), contenuParametrique(parametrique))} style={{ ...s.bouton(), marginTop: 8 }} data-plan-v2-telecharger-parametrique="">
        <Icon as={Download} size={14}/> Télécharger (JSON)
      </button>
    </div>
  );
}
