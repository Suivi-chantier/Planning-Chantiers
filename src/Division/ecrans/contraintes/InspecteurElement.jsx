// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : fiche de l'élément sélectionné
// (PropertiesPanel.tsx de Profero Plan). Objet du plan → FicheObjet ;
// contrainte → FicheContrainte. Communs : verrou et commentaire, verdicts du
// moteur de règles sur l'état courant. Chaque modification est une opération
// de Profero Plan transmise à l'écran (onOps → executerActionPlan).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from "react";
import { ChevronLeft, Lock, Unlock } from "lucide-react";
import { Icon } from "../../../ui";
import { opCommentaire, opVerrou } from "../../contraintes/outilsSaisie.js";
import { LIBELLE_ACTION, LIBELLE_GAMME, LIBELLE_VERDICT, verdictsElement } from "../../contraintes/analyseContraintes.js";
import { Pastille, Section, champStyle } from "./uiContraintes.jsx";
import FicheObjet from "./FicheObjet.jsx";
import FicheContrainte from "./FicheContrainte.jsx";
import { VAR } from "../couleursPlan.js";
import { traduireTexte } from "../vocabulaire.js";

const GENRE_VERDICT = { PASS: "validated", CONDITIONAL: "conditional", UNKNOWN: "unknown", FAIL: "blocking" };

/** Verrouiller / déverrouiller et commentaire technique (LockAndComment). */
export function VerrouCommentaire({ T, s, id, verrouille, commentaire, lectureSeule, onOps }) {
  const [texte, setTexte] = useState(commentaire ?? "");
  useEffect(() => setTexte(commentaire ?? ""), [id, commentaire]);
  return (
    <Section T={T} titre="Verrouillage et commentaire" data-plan-v2-verrou={id}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" disabled={lectureSeule} aria-pressed={verrouille} onClick={() => onOps([opVerrou(id, verrouille)])} style={s.bouton(!lectureSeule)}>
          <Icon as={verrouille ? Unlock : Lock} size={13}/> {verrouille ? "Déverrouiller" : "Verrouiller"}
        </button>
        {verrouille && <span style={{ fontSize: 12 }}>Verrouillé : aucune modification possible.</span>}
      </div>
      <textarea aria-label="Commentaire technique" rows={2} value={texte} disabled={lectureSeule || verrouille}
        onChange={(e) => setTexte(e.target.value)} placeholder="Commentaire technique" style={{ ...champStyle(T), marginTop: 6 }}/>
      <button type="button" disabled={lectureSeule || verrouille || texte === (commentaire ?? "")}
        onClick={() => onOps([opCommentaire(id, texte)])} style={{ ...s.boutonDiscret, marginTop: 4 }}>Enregistrer le commentaire</button>
    </Section>
  );
}

/** Ce que dit le moteur de règles sur l'état courant (murs : ouvrir / supprimer ; pièces : usage habitable). */
function Verdicts({ T, etat, id, configGammes, gamme }) {
  let liste = [];
  try { liste = verdictsElement(etat, id, configGammes, gamme); } catch (e) { return <div style={{ color: VAR.etat.bloquant.texte, fontSize: 12 }}>Moteur de règles : {String(e?.message || e)}</div>; }
  if (!liste.length) return null;
  return (
    <Section T={T} titre={`Moteur de règles (gamme ${LIBELLE_GAMME[gamme] || gamme})`} data-plan-v2-verdicts={id}>
      {liste.map(({ action, resultat: r }) => (
        <div key={action} style={{ marginBottom: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 6, fontSize: 12.5, fontWeight: 700 }}>
            {LIBELLE_ACTION[action]} <Pastille genre={GENRE_VERDICT[r.verdict]} data-plan-v2-verdict={r.verdict}>{LIBELLE_VERDICT[r.verdict]}</Pastille>
          </div>
          <ul style={{ margin: "2px 0 0", paddingLeft: 16, fontSize: 11.5, color: T.textSub }}>
            {r.evaluations.filter((x) => x.status !== "PASS" || x.severity !== "INFO").map((x, i) => (
              <li key={i}>{traduireTexte(x.explanation)}{x.required_validation ? ` — à obtenir : ${x.required_validation}` : ""}</li>
            ))}
          </ul>
        </div>
      ))}
      <div style={{ fontSize: 11, color: T.textMuted }}>Règles internes de préfaisabilité : jamais une attestation de conformité ; une inconnue n'est jamais « possible ».</div>
    </Section>
  );
}

export default function InspecteurElement({ T, s, etat, id, lectureSeule, onOps, onSelection, onRetour, configGammes, gamme, niveau }) {
  const objet = etat.objects[id] ? { id, ...etat.objects[id] } : null;
  const contrainte = etat.constraints[id] ? { id, ...etat.constraints[id] } : null;
  const el = objet || contrainte;
  return (
    <div data-plan-v2-fiche-contraintes={id}>
      <button type="button" onClick={onRetour} style={{ ...s.boutonDiscret, marginBottom: 8 }}><Icon as={ChevronLeft} size={13}/> Retour à la revue</button>
      {!el ? <div style={s.vide}>Élément {id} introuvable dans cette version du plan.</div> : (<>
        {objet && <FicheObjet T={T} s={s} etat={etat} o={objet} lectureSeule={lectureSeule} onOps={onOps} onSelection={onSelection} niveau={niveau}/>}
        {contrainte && <FicheContrainte T={T} s={s} c={contrainte} lectureSeule={lectureSeule} onOps={onOps} onSelection={onSelection}/>}
        {objet && <Verdicts T={T} etat={etat} id={id} configGammes={configGammes} gamme={gamme}/>}
        <VerrouCommentaire T={T} s={s} id={id} verrouille={!!el.locked} commentaire={el.comment} lectureSeule={lectureSeule} onOps={onOps}/>
      </>)}
    </div>
  );
}
