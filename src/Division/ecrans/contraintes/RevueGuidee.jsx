// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes : revue guidée du niveau (GuidedReview de
// ConstraintsSpace.tsx, Profero Plan). Informations RÉELLES (revue du plan +
// rapport de préparation 3A) classées en blocages, à confirmer, réserves,
// compléments ; revue par thème ; « Confirmer les N éléments proposés » ;
// validation technique ; règles PRO ; contraintes saisies. Tout est recalculé
// sur l'état courant à chaque nouvelle version (analyserContraintes).
// ─────────────────────────────────────────────────────────────────────────────
import React from "react";
import { CATEGORIES } from "../../regles/catalogue.js";
import { LIBELLE_GENRE, NIVEAUX_REVUE, comptesRevue, operationConfirmerTout } from "../../contraintes/revueGuidee.js";
import { LIBELLE_CONFIRMATION } from "../../contraintes/outilsSaisie.js";
import { Pastille, Section, lienStyle } from "./uiContraintes.jsx";
import ValidationTechnique from "./ValidationTechnique.jsx";
import { CIBLES_ACTION } from "../etude/ciblesAction.js";
import ReglesPro from "./ReglesPro.jsx";
import ContoursInvalides from "../plan/ContoursInvalides.jsx";
import { contoursInvalides } from "../../niveaux/niveaux.js";
import { VAR, tonStatut } from "../couleursPlan.js";
import { libelleEquipement, revueAffichee, traduireTexte } from "../vocabulaire.js";
import { compteHauteurs } from "./hauteursPieces.js";

// Thème « Hauteurs » : ce que veut dire « sans hauteur propre » (tâche 1 du projet plan-decoupe-premiers-retours).
const texteTheme = (t, rv, etat, niveau) => (t.nom !== "Hauteurs" || !niveau ? traduireTexte(t.texte)
  : compteHauteurs({ nbPieces: Object.values(etat.objects).filter((o) => o.element_type === "ROOM" && o.kind === "POLYGON").length,
    sansHauteurPropre: rv.rooms_without_ceiling_height.length, niveau }).map((h) => h.texte).join(" · ") || traduireTexte(t.texte));

const COULEUR = Object.fromEntries(["blocking", "conditional", "unknown", "info"].map((g) => [g, VAR.etat[tonStatut(g)].bord]));

// Liens « Localiser #1 … #8 » ; « +41 » est cliquable et affiche tous les
// liens (« Réduire » revient aux 8 premiers). alignItems : baseline pour que
// « +41 » reste sur la ligne des liens.
function Refs({ refs, etat, localiser }) {
  const [tout, setTout] = React.useState(false);
  const ok = (refs || []).filter((r) => etat.objects[r] || etat.constraints[r]);
  if (!ok.length) return null;
  const lien = { ...lienStyle, fontSize: 12 };
  return (
    <span data-refs-localiser style={{ display: "inline-flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
      {(tout ? ok : ok.slice(0, 8)).map((r, i) => (
        <button key={r} type="button" title="Sélectionner et localiser sur le plan" style={lien} onClick={() => localiser(r)}>
          {i === 0 ? "Localiser " : ""}#{i + 1}
        </button>
      ))}
      {ok.length > 8 && (
        <button type="button" style={lien} title={tout ? "N'afficher que les 8 premiers" : `Afficher les ${ok.length - 8} autres`}
          onClick={() => setTout((v) => !v)}>{tout ? "Réduire" : `+${ok.length - 8}`}</button>
      )}
    </span>
  );
}

function Stat({ T, libelle, valeur }) {
  return (
    <div style={{ flex: "1 1 70px", border: `1px solid ${T.border}`, borderRadius: 10, padding: "8px 8px" }}>
      <div style={{ fontSize: 18, fontWeight: 800 }}>{valeur}</div><div style={{ fontSize: 12, color: T.textSub }}>{libelle}</div>
    </div>
  );
}

function ListeContraintes({ T, etat, localiser }) {
  const liste = Object.entries(etat.constraints).map(([id, c]) => ({ id, ...c }));
  return (
    <Section T={T} titre="Contraintes saisies" compte={<span style={{ fontSize: 12, color: T.textSub }}>{liste.length}</span>} ouverte={false} data-plan-v2-liste-contraintes={liste.length}>
      {!liste.length && <div style={{ fontSize: 12, color: T.textSub }}>Aucune contrainte. Outils Point, Ligne ou Zone dans la barre du plan.</div>}
      {Object.entries(CATEGORIES).map(([k, lib]) => {
        const items = liste.filter((c) => c.category === k);
        if (!items.length) return null;
        return (
          <div key={k}>
            <div style={{ fontWeight: 700, fontSize: 12, marginTop: 4 }}>{lib}</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13 }}>
              {items.map((c) => (
                <li key={c.id}><button type="button" style={lienStyle} onClick={() => localiser(c.id, c.target_stable_id)}>{libelleEquipement(c.type) ?? c.type}</button>
                  {" · "}{c.confirmation === "CONFIRMED" ? "confirmée" : LIBELLE_CONFIRMATION[c.confirmation].toLowerCase()}{c.locked ? " · 🔒" : ""}</li>
              ))}
            </ul>
          </div>
        );
      })}
    </Section>
  );
}

export default function RevueGuidee({ T, s, etat, analyse, lectureSeule, onOps, localiser, validation, reglagesPro, niveau = null }) {
  // NO_KNOWN_CONNECTION rangé en information à l'écran (sortie du module inchangée : vocabulaire.revueAffichee).
  const { revue: rv, themes } = analyse;
  const groupes = revueAffichee(analyse.groupes);
  const n = comptesRevue(groupes);
  return (
    <div data-plan-v2-revue-guidee="" data-plan-cible-action={CIBLES_ACTION.revueContraintes}>
      {analyse.erreur && <div style={{ ...s.erreur, fontSize: 12, marginBottom: 8 }}>{analyse.erreur} — les informations qui en dépendent restent inconnues.</div>}
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }} data-plan-v2-revue-comptes={`${n.blocages}/${n.aConfirmer}/${n.reserves}/${n.complements}`}>
        <Stat T={T} libelle="Blocages" valeur={n.blocages}/><Stat T={T} libelle="À confirmer" valeur={n.aConfirmer}/>
        <Stat T={T} libelle="Réserves" valeur={n.reserves}/><Stat T={T} libelle="Compléments" valeur={n.complements}/>
      </div>
      {NIVEAUX_REVUE.map((l) => (
        <Section key={l.cle} T={T} titre={l.titre} ouverte={l.cle !== "info" && groupes[l.cle].length > 0}
          compte={<Pastille genre={groupes[l.cle].length ? l.genre : "validated"}>{groupes[l.cle].length}</Pastille>} data-plan-v2-revue={l.cle}>
          {!groupes[l.cle].length && <div style={{ fontSize: 12, color: T.textSub }}>Rien à signaler.</div>}
          {groupes[l.cle].map((it) => (
            <div key={it.cle} style={{ borderLeft: `3px solid ${COULEUR[l.genre]}`, padding: "4px 8px", margin: "4px 0", fontSize: 13 }}>
              {traduireTexte(it.texte)}
              {it.cle === "GEOMETRY_INVALID" ? <ContoursInvalides contours={contoursInvalides(etat)} localiser={localiser}/>
                : <div><Refs refs={it.refs} etat={etat} localiser={localiser}/></div>}
            </div>
          ))}
        </Section>
      ))}
      <Section T={T} titre="Revue par thème" data-plan-v2-themes="">
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}><tbody>
          {themes.map((t) => (
            <tr key={t.nom} style={{ borderBottom: `1px solid ${T.border}` }}>
              <td style={{ padding: "4px 4px", fontWeight: 700, verticalAlign: "top" }}>{t.nom}</td>
              <td style={{ padding: "4px 4px", verticalAlign: "top" }}><Pastille genre={t.genre}>{LIBELLE_GENRE[t.genre]}</Pastille></td>
              <td style={{ padding: "4px 4px" }}>{texteTheme(t, rv, etat, niveau)}<div><Refs refs={t.refs} etat={etat} localiser={localiser}/></div></td>
            </tr>
          ))}
        </tbody></table>
      </Section>
      {rv.unconfirmed_count > 0 && (
        <button type="button" disabled={lectureSeule} style={{ ...s.boutonPrincipal(!lectureSeule), margin: "8px 0" }} data-plan-v2-confirmer-tout={rv.unconfirmed_count}
          onClick={() => window.confirm(`Confirmer les ${rv.unconfirmed_count} éléments proposés (types inchangés) ? Annulable.`) && onOps([operationConfirmerTout(rv)])}>
          Confirmer les {rv.unconfirmed_count} éléments proposés
        </button>
      )}
      <ValidationTechnique T={T} s={s} {...validation} lectureSeule={lectureSeule} localiser={localiser} etat={etat}/>
      <ReglesPro T={T} analyse={analyse} reglagesPro={reglagesPro} localiser={localiser}/>
      <ListeContraintes T={T} etat={etat} localiser={localiser}/>
    </div>
  );
}
