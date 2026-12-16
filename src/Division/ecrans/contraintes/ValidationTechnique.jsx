// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : validation technique du niveau
// (ConstraintsSpace.tsx de Profero Plan). Exige une géométrie validée sur la
// version courante ; les inconnues restent des réserves, jamais une conformité.
// Le résultat (même refusé) est enregistré dans division_validations_niveau.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { LIBELLES_STATUT as LIBELLE_STATUT } from "../../contraintes/validationNiveau.js";
import { Pastille, Section, champStyle, lienStyle } from "./uiContraintes.jsx";
import { VAR } from "../couleursPlan.js";

const GENRE = { NONE: "neutral", VALIDATED: "validated", VALIDATED_WITH_RESERVES: "conditional", REFUSED: "blocking", STALE: "unknown" };
const dateFr = (d) => (d ? new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "");

function Liste({ items, signe, couleur, etat, localiser }) {
  return (items || []).map((b, i) => {
    const ref = (b.refs || []).find((r) => etat.objects[r] || etat.constraints[r]);
    return (
      <div key={i} style={{ color: couleur, fontSize: 12.5 }}>{signe} {String(b.message)}
        {ref && <> <button type="button" style={{ ...lienStyle, fontSize: 11.5 }} onClick={() => localiser(ref)}>Localiser</button></>}</div>
    );
  });
}

export default function ValidationTechnique({ T, s, statut, derniere, erreur, enCours, onValider, lectureSeule, etat, localiser }) {
  const [note, setNote] = useState("");
  const g = statut?.geometry?.status ?? null;
  const t = statut?.technical?.status ?? null;
  return (
    <Section T={T} titre="Validation technique du niveau" ouverte={false} data-plan-v2-validation-technique={t || "inconnu"}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5, marginBottom: 6 }}>
        <span>Géométrie : {g ? <Pastille genre={GENRE[g]}>{LIBELLE_STATUT[g]}</Pastille> : <span style={s.inconnu}>inconnue</span>}</span>
        <span>Validation technique : {t ? <Pastille genre={GENRE[t]}>{LIBELLE_STATUT[t]}</Pastille> : <span style={s.inconnu}>inconnue</span>}</span>
      </div>
      <div style={{ fontSize: 11.5, color: T.textMuted }}>Exige une géométrie validée sur la version courante. Les inconnues restent des réserves : jamais une conformité.</div>
      <textarea aria-label="Note de validation" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (facultative)" style={{ ...champStyle(T), margin: "6px 0" }}/>
      <button type="button" disabled={lectureSeule || enCours} onClick={() => onValider(note)} style={s.boutonPrincipal(!lectureSeule && !enCours)}>
        {enCours ? "Validation…" : "Valider techniquement le niveau"}
      </button>
      {erreur && <div style={{ ...s.erreur, fontSize: 12, marginTop: 6 }}>{erreur}</div>}
      {derniere && (
        <div data-plan-v2-resultat-validation={derniere.statut} style={{ marginTop: 8, padding: "6px 8px", borderRadius: 8, border: `1px solid ${T.border}` }}>
          <div style={{ fontWeight: 800, fontSize: 12.5, marginBottom: 2 }}>
            Validation technique : <Pastille genre={GENRE[derniere.statut]}>{LIBELLE_STATUT[derniere.statut]}</Pastille>
            <span style={{ fontWeight: 400, color: T.textMuted, marginLeft: 6 }}>plan version {derniere.version_plan} · {dateFr(derniere.created_at)}</span>
          </div>
          <Liste items={derniere.bloquants} signe="✕" couleur={VAR.etat.bloquant.texte} etat={etat} localiser={localiser}/>
          <Liste items={derniere.reserves} signe="⚠" couleur={VAR.etat.reserve.texte} etat={etat} localiser={localiser}/>
          {derniere.note && <div style={{ fontSize: 12, color: T.textSub }}>Note : {derniere.note}</div>}
        </div>
      )}
    </Section>
  );
}
