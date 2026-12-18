// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — plan d'un niveau : import du relevé, plan affiché
// (version courante, relue à l'ouverture), résumé à côté, rapport d'import.
// Analyse (contrôle de la géométrie, revue) : analyserPlan du moteur, sur
// l'état enregistré (VuePlan.jsx). Sous le plan (tâche 7) : niveau actif,
// validation de la géométrie et sortie paramétrique (BlocNiveauPlan.jsx).
// Onglet « Contraintes » (tâche 10) : saisie des contraintes, revue guidée,
// validation technique (ecrans/contraintes/EcranContraintes.jsx).
// Onglet « Découpes (modes A et B) » : scénarios de regroupement de pièces sur la
// version courante (decoupes/PanneauDecoupes.jsx). Onglet « Usages » : saisie,
// statuts et affectations d'usages sur une variante (usages/PanneauUsages.jsx).
// Onglet « Exports » (tâche 18) : fichiers JSON de l'original (exports/PanneauExports.jsx).
// Depuis la tâche 3 du projet design-profero-plan, l'étude est en onglets
// (etude/ContenuOngletEtude.jsx) : la vue est choisie par l'onglet de l'étude
// (`vue`, `onVue`) et seuls les sous-onglets `onglets` s'affichent ici (« Plan
// et import » et « Contraintes » dans l'onglet Plan). Sans plan, une vue qui en a
// besoin affiche `messageSansPlan` (quoi faire d'abord) au lieu de l'import.
// Projet plan-decoupe-premiers-retours, tâche 1 : `demande` (barre d'avancement :
// placer l'entrée, voir les pièces qui se recouvrent) est transmise à la vue
// concernée ; « Ce n'est pas une pièce » (fiche d'une pièce, onglet Plan) écrit
// la même opération que « Reclasser… › Aucun de ces types » des Contraintes.
// Tâche 2 : PDF iMapper du niveau (fiche relue dans le stockage privé,
// pdfImapperDonnees.js), rapproché du plan par la surface (pdfImapperPlan.mjs) et
// partagé par PdfPlanContexte : noms « Pièce N » partout, photos de la pièce
// choisie ; bloc de contrôle sous l'import (BlocPdfImapper.jsx).
// Tâche 4 : correction de deux pièces qui se recouvrent (opération
// resolve_room_overlap, ou classify pour « n'est pas une pièce ») : nouvelle
// version du plan, puis « Annuler la correction » (annuler, comme Contraintes).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../../supabase";
import { lireVersionCourante } from "../../donnees/planDonnees.js";
import { lireImportEtFichier } from "../../donnees/importDonnees.js";
import { executerActionPlan } from "../../donnees/editionPlanDonnees.js";
import { opReclasser } from "../../contraintes/outilsSaisie.js";
import { nomElement } from "../nomsPieces.js";
import { texteCorrectionAppliquee } from "./correctionsRecouvrement.js";
import { lirePdfNiveau } from "../../donnees/pdfImapperDonnees.js";
import { rapprocherPdfPlan } from "./pdfImapperPlan.js";
import { PdfPlanContexte } from "./pdfPlanContexte.js";
import BlocPdfImapper from "./BlocPdfImapper.jsx";
import BlocImport from "./BlocImport.jsx";
import VuePlan from "./VuePlan.jsx";
import RapportImport from "./RapportImport.jsx";
import PanneauDecoupes from "../decoupes/PanneauDecoupes.jsx";
import PanneauUsages from "../usages/PanneauUsages.jsx";
import BlocNiveauPlan from "./BlocNiveauPlan.jsx";
import EcranContraintes from "../contraintes/EcranContraintes.jsx";
import PanneauExports from "../exports/PanneauExports.jsx";

const dateFr = (d) => (d ? new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "");
const ORIGINE = { IMPORT: "import du relevé", USER_EDIT: "modification", UNDO: "annulation", REDO: "rétablissement", CHECKPOINT: "jalon" };

const ONGLETS = [["plan", "Plan et import"], ["contraintes", "Contraintes"], ["decoupes", "Découpe"], ["usages", "Usages"], ["exports", "Export"]];
const TOUS = ONGLETS.map(([k]) => k);

export default function PanneauPlan({ T, s, etude, niveau, lectureSeule = false, onVersion, onNiveauModifie, onStatut, fichierPropose = null,
  vue: vueImposee = null, onVue = null, onglets = TOUS, messageSansPlan = null, demande = null, pdfPropose = null }) {
  const [plan, setPlan] = useState({ charge: false, version: null, erreur: null });
  const [rapport, setRapport] = useState({ import: null, fichier: null, erreur: null });
  const [message, setMessage] = useState(null);
  const [vueLocale, setVueLocale] = useState("plan");
  const vue = vueImposee ?? vueLocale;
  const setVue = onVue || setVueLocale;

  const charger = useCallback(async () => {
    setPlan({ charge: false, version: null, erreur: null });
    setRapport({ import: null, fichier: null, erreur: null });
    const v = await lireVersionCourante(supabase, niveau.id);
    setPlan({ charge: true, version: v.version, erreur: v.erreur });
    if (v.version?.import_id) {
      const r = await lireImportEtFichier(supabase, v.version.import_id);
      setRapport({ import: r.import, fichier: r.fichier, erreur: r.erreur });
    }
  }, [niveau.id]);
  useEffect(() => { setMessage(null); charger(); }, [charger]);
  const [pdf, setPdf] = useState({ charge: false, fiche: null, erreur: null });
  const [pdfAEnregistrer, setPdfAEnregistrer] = useState(null); // { fichier, existant, n }
  useEffect(() => {
    let actif = true;
    setPdf({ charge: false, fiche: null, erreur: null });
    lirePdfNiveau({ etudeId: etude.id, niveauId: niveau.id }).then((r) => { if (actif) setPdf({ charge: true, fiche: r.fiche, erreur: r.erreur }); });
    return () => { actif = false; };
  }, [etude.id, niveau.id]);
  const joindrePdf = (p) => { if (p?.fichier) setPdfAEnregistrer({ ...p, n: Date.now() }); };

  const importe = ({ version, etat, importLigne, fichier, message: m, pdf: pdfJoint }) => {
    setPlan({ charge: true, version: { ...version, etat }, erreur: null });
    setRapport({ import: importLigne, fichier, erreur: null });
    setMessage(m);
    onVersion?.(niveau.id, version);
    joindrePdf(pdfJoint);
  };

  const v = plan.version;
  const rapprochement = useMemo(() => rapprocherPdfPlan(v?.etat, pdf.fiche), [v?.etat, pdf.fiche]);
  const contexte = useMemo(() => ({ ...pdf, rapprochement }), [pdf, rapprochement]);
  const versionContraintes = (nv) => { setPlan({ charge: true, version: nv, erreur: null }); onVersion?.(niveau.id, nv); };
  const [retrait, setRetrait] = useState(false);
  const [annulable, setAnnulable] = useState(null); // version créée par la dernière correction (« Annuler la correction »)
  const corriger = async (option) => {
    setRetrait(true);
    const r = await executerActionPlan(supabase, { etudeId: etude.id, niveauId: niveau.id, versionBase: v.version, action: "edition", operations: option.operations });
    setRetrait(false);
    if (r.erreur) { setMessage(`Correction impossible : ${r.erreur}`); return false; }
    versionContraintes({ ...r.version, etat: r.etat });
    setMessage(texteCorrectionAppliquee(option));
    setAnnulable(r.version.version);
    return true;
  };
  const annulerCorrection = async () => {
    setRetrait(true);
    const r = await executerActionPlan(supabase, { etudeId: etude.id, niveauId: niveau.id, versionBase: v.version, action: "annuler" });
    setRetrait(false);
    setAnnulable(null);
    if (r.erreur) { setMessage(`Annulation impossible : ${r.erreur}`); return; }
    versionContraintes({ ...r.version, etat: r.etat });
    setMessage("Correction annulée : le plan est revenu à la version précédente.");
  };
  const retirerPiece = async (id) => {
    const nom = nomElement(v.etat, id, { noms: rapprochement.avecPdf ? rapprochement.noms : null });
    if (!window.confirm(`« ${nom} » n'est pas une pièce ?\nElle sort de la liste des pièces. Annulable dans Plan › Contraintes, « Annuler ».`)) return;
    setRetrait(true);
    const r = await executerActionPlan(supabase, { etudeId: etude.id, niveauId: niveau.id, versionBase: v.version, action: "edition", operations: [opReclasser(id, "NONE")] });
    setRetrait(false);
    if (r.erreur) { setMessage(`Retrait impossible : ${r.erreur}`); return; }
    versionContraintes({ ...r.version, etat: r.etat });
    setMessage(`« ${nom} » retirée des pièces (annulable dans Plan › Contraintes).`);
  };
  return (
    <PdfPlanContexte.Provider value={contexte}>
    <div data-plan-v2-panneau={niveau.id}>
      {v && onglets.length > 1 && (
        <div role="tablist" style={{ ...s.barreOnglets, marginBottom: 12 }}>
          {ONGLETS.filter(([k]) => onglets.includes(k)).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={vue === k} aria-pressed={vue === k} data-plan-v2-onglet={k} data-plan-v2-vue={k}
              onClick={() => setVue(k)} style={s.onglet(vue === k)}>{l}</button>
          ))}
        </div>
      )}
      {!v && plan.charge && !plan.erreur && messageSansPlan && vue !== "plan" && vue !== "contraintes" ? messageSansPlan
      : v && vue === "decoupes" ? (
        <PanneauDecoupes key={`${niveau.id}:${v.version}`} T={T} s={s} etude={etude} niveau={niveau} version={v} lectureSeule={lectureSeule}/>
      ) : v && vue === "usages" ? (
        <PanneauUsages key={niveau.id} T={T} s={s} etude={etude} niveau={niveau} lectureSeule={lectureSeule}/>
      ) : v && vue === "exports" ? (
        <PanneauExports key={`${niveau.id}:${v.version}`} T={T} s={s} client={supabase} niveau={niveau} version={v} importLigne={rapport.import} erreurImport={rapport.erreur}/>
      ) : v && vue === "contraintes" ? (
        <EcranContraintes T={T} s={s} etude={etude} niveau={niveau} version={v} lectureSeule={lectureSeule} onVersion={versionContraintes} demande={demande}/>
      ) : (<>
      {!lectureSeule && !plan.erreur && plan.charge && (
        <BlocImport s={s} T={T} etude={etude} niveau={niveau} versionCourante={v} importCourant={rapport.import} onImporte={importe} fichierPropose={fichierPropose}
          pdfPropose={pdfPropose} onPdf={joindrePdf}/>
      )}
      {(v || pdfAEnregistrer) && plan.charge && !plan.erreur && (
        <BlocPdfImapper T={T} s={s} etude={etude} niveau={niveau} pdf={pdf} rapprochement={rapprochement} aEnregistrer={pdfAEnregistrer}
          onFiche={(fiche) => setPdf({ charge: true, fiche, erreur: null })}/>
      )}
      {lectureSeule && <div style={{ fontSize: 13, color: T.textSub }}>Étude archivée : consultation seule.</div>}
      <div style={{ marginTop: 12 }}>
        {!plan.charge ? <div style={s.vide}>Chargement du plan…</div>
          : plan.erreur ? (
            <div style={s.erreur}>Plan illisible ({plan.erreur}) : il ne peut pas être affiché.
              <button onClick={charger} style={{ ...s.bouton(), marginLeft: 8 }}>Réessayer</button></div>
          ) : !v ? <div style={s.vide}>Aucun plan pour ce niveau : importez le relevé iMapper (DXF).</div>
          : (<>
            <div style={{ fontSize: 13, color: T.textSub, marginBottom: 8 }} data-plan-v2-version={v.version}>
              Version {v.version} du plan · {ORIGINE[v.origine] || v.origine} · {dateFr(v.created_at)}
              {message ? <span style={{ marginLeft: 8, color: T.text }} data-plan-v2-message="">— {message}</span> : null}
              {annulable === v.version && !lectureSeule && (
                <button type="button" data-plan-v2-annuler-correction="" disabled={retrait} onClick={annulerCorrection} style={{ ...s.bouton(!retrait), marginLeft: 8 }}>Annuler la correction</button>
              )}
            </div>
            <VuePlan T={T} s={s} etat={v.etat} niveau={niveau} version={v.version} cleCadrage={`${niveau.id}:${v.version}`} demande={demande}
              onRetirerPiece={lectureSeule ? null : retirerPiece} occupe={retrait} onCorriger={lectureSeule ? null : corriger}
              panneau={({ analyse, mesure, contours, localiser }) => (
                <BlocNiveauPlan T={T} s={s} client={supabase} etude={etude} niveau={niveau} version={v.version} analyse={analyse} mesure={mesure} contours={contours} localiser={localiser}
                  rapport={rapport.import?.rapport} lectureSeule={lectureSeule} onNiveauModifie={onNiveauModifie} onStatut={onStatut} onRecharger={charger}/>
              )}/>
            <div style={{ marginTop: 16 }}>
              <div style={{ ...s.titre, fontSize: 14 }}>Rapport d'import</div>
              {rapport.erreur ? <div style={s.erreur}>Rapport illisible ({rapport.erreur}).</div>
                : <RapportImport s={s} T={T} importLigne={rapport.import} fichier={rapport.fichier}/>}
            </div>
          </>)}
      </div>
      </>)}
    </div>
    </PdfPlanContexte.Provider>
  );
}
