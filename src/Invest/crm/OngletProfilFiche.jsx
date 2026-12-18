// src/Invest/crm/OngletProfilFiche.jsx — onglet « Profil » de la fiche client, maquette B (projet
// fiche-client-salesforce, tâche 7). Saisie du conseiller.
//
// En haut, l'état de la validation (« Profil validé le … par … », « modifié depuis la validation », « jamais validé »)
// et le bouton « Valider le profil ». Puis le profil investisseur en trois groupes (profilInvestisseur) :
//   · Projet et financement — budget, apport, capacité d'emprunt : les MÊMES champs que l'en-tête (modifier ici change
//     l'en-tête, et inversement) ;
//   · Objectifs — objectif, rendement minimum, horizon, délai, type de bien, secteur, travaux, fiscalité, remarques ;
//   · Situation — familiale, professionnelle, revenus, épargne : lues dans le patrimoine ou l'étude patrimoniale,
//     modifiables dans le patrimoine (juste dessous) ou dans l'étude.
// Modification sur place (même composant que les onglets Dossier et Biens : clic ou ✎, Entrée enregistre, Échap annule ;
// liste de choix : enregistrée dès le choix). Une valeur vide est refusée : rien n'est effacé. Donnée absente :
// « non renseigné » ; lecture impossible : « lecture impossible ». Source de chaque champ : origine (fiche client,
// étude, patrimoine) et, si tracée, qui l'a saisi et quand.
// Enfin le patrimoine du client (FichePatrimoine), repris tel quel de l'ancien onglet « Patrimoine ».
// AUCUN calcul ici (ficheProfilVue.mjs) ; écritures : profilEcriture.js.
import React, { useMemo, useState } from "react";
import { profilInvestisseur } from "./ficheProfilVue";
import { enregistrerChampProfil, validerProfil } from "./profilEcriture";
import { ValeurModifiable } from "./OngletDossierFiche";
import FichePatrimoine from "./FichePatrimoine";
import { SectionBloc, Discret, ROUGE, ORANGE, VERT, GRIS } from "./ui";

const CSS = `
  .profil-grille{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:32px}
  .profil-ligne{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:8px 4px;min-width:0}
  .dos-valeur{background:none;border:0;padding:0;font:inherit;text-align:right;cursor:pointer;color:inherit}
  .dos-valeur:hover{text-decoration:underline}
  @media (max-width:900px){.profil-grille{grid-template-columns:minmax(0,1fr)}}
`;

const COULEUR_VALIDATION = { valide: VERT, modifie: ORANGE, jamais: GRIS, inverifiable: ORANGE, indisponible: ROUGE };

/** Bandeau de validation : état + bouton « Valider le profil ». */
function Validation({ T, profil, monId, clientId, onChange }) {
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState("");
  const v = profil.validation;
  const couleur = COULEUR_VALIDATION[v.etat] || GRIS;
  const valider = async () => {
    setEnvoi(true); setErreur("");
    const e = await validerProfil({ clientId, profil, auteurId: monId });
    setEnvoi(false);
    if (e) setErreur(e); else onChange();
  };
  return (
    <div data-validation-profil={v.etat} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap",
      padding: "10px 14px", borderRadius: 8, border: `1px solid ${couleur}55`, background: `${couleur}10` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: couleur }}>{v.etat === "valide" ? "✓ " : ""}{v.texte}</div>
        {v.etat === "modifie" && <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 2 }}>Modifié depuis : {v.ecarts.join(", ")}</div>}
        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>{profil.renseignes} information(s) renseignée(s) sur {profil.total}.</div>
        {erreur && <div role="alert" style={{ fontSize: 12.5, color: ROUGE, marginTop: 4 }}>{erreur}</div>}
      </div>
      {v.etat !== "indisponible" && (
        <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" disabled={envoi} onClick={valider}
          title="Signe le profil tel qu'il est affiché : toute modification ultérieure sera signalée">
          {envoi ? "Validation…" : v.etat === "valide" ? "Valider à nouveau" : "Valider le profil"}
        </button>
      )}
    </div>
  );
}

/** Une ligne du profil : libellé, origine / source, valeur (modifiable sur place si le champ l'est). */
function LigneProfil({ T, l, clientId, monId, onChange, onAller }) {
  const detail = [l.origine ? `source : ${l.origine}` : null, l.source].filter(Boolean).join(" · ");
  return (
    <div className="profil-ligne" data-champ-profil={l.cle} style={{ borderBottom: `1px solid ${T.rowBorder || T.border}`, fontSize: 14 }}>
      <span style={{ minWidth: 0 }}>
        <span style={{ color: T.textSub }}>{l.libelle}</span>
        {detail && <span style={{ display: "block", fontSize: 11.5, color: T.textMuted }}>{detail}</span>}
        {l.remarque && <span style={{ display: "block", fontSize: 11.5, color: T.textMuted }}>{l.remarque}</span>}
      </span>
      <span style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-end", minWidth: 0, textAlign: "right" }}>
        {l.illisible
          ? <span style={{ color: ROUGE, fontWeight: 600 }}>{l.texte}</span>
          : <ValeurModifiable T={T} texte={l.texte} renseigne={l.renseigne} libelle={l.libelle} options={l.type === "choix" ? l.options : null}
              type={l.type === "euros" || l.type === "pourcentage" ? "nombre" : "texte"} valeur={l.valeurSaisie ?? ""}
              onEnregistrer={l.modifiable ? async (saisie) => {
                const e = await enregistrerChampProfil({ clientId, cle: l.cle, saisie, auteurId: monId || null });
                if (!e) onChange();
                return e;
              } : null} />}
        {!l.modifiable && l.lien && (
          <button type="button" className="dos-valeur" style={{ fontSize: 11.5, color: T.accent }} onClick={() => onAller(l.lien)}>
            {l.lien === "etude" ? "modifier dans l'étude patrimoniale →" : "modifier dans le patrimoine ↓"}
          </button>
        )}
      </span>
    </div>
  );
}

export default function OngletProfilFiche({ T, client, structuration, structurationIllisible = false, vue, completude, personnes = [], patrimoineIllisible = false,
  utilisateurs = [], monId = "", dossierEnCours = null, onChange, onNouvelleMission, onOuvrirEtude }) {
  const profil = useMemo(() => profilInvestisseur({ client, structuration, structurationIllisible, patrimoine: vue?.patrimoine ?? null, patrimoineIllisible, personnes, utilisateurs }),
    [client, structuration, structurationIllisible, vue, patrimoineIllisible, personnes, utilisateurs]);
  const aller = (lien) => {
    if (lien === "etude") { onOuvrirEtude?.(); return; }
    const el = typeof document !== "undefined" ? document.getElementById("fiche-patrimoine") : null;
    if (el?.scrollIntoView) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div data-onglet-profil="oui" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <style>{CSS}</style>
      <Validation T={T} profil={profil} monId={monId} clientId={client.id} onChange={onChange} />
      {profil.groupes.map((g) => (
        <SectionBloc key={g.cle} T={T} titre={g.titre}>
          <div className="profil-grille" data-groupe-profil={g.cle}>
            {g.lignes.map((l) => <LigneProfil key={l.cle} T={T} l={l} clientId={client.id} monId={monId} onChange={onChange} onAller={aller} />)}
          </div>
          {g.cle === "projet" && <Discret T={T} style={{ marginTop: 8 }}>Budget, apport et capacité d'emprunt sont ceux de l'en-tête de la fiche : une modification ici les change aussi en haut.</Discret>}
          {g.cle === "situation" && <Discret T={T} style={{ marginTop: 8 }}>Ces informations ne sont pas recopiées : elles viennent du patrimoine du client (ci-dessous) ou de l'étude patrimoniale, et se modifient là.</Discret>}
        </SectionBloc>
      ))}
      {/* Patrimoine (contenu de l'ancien onglet « Patrimoine », repris tel quel). */}
      <div id="fiche-patrimoine" style={{ scrollMarginTop: 12 }}>
        <FichePatrimoine T={T} client={client} vue={vue} completude={completude} dossierEnCours={dossierEnCours} onNouvelleMission={onNouvelleMission} />
      </div>
    </div>
  );
}
