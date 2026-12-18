// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran Contraintes d'un niveau (ConstraintsSpace.tsx et
// PlanStage.tsx de Profero Plan). Plan avec outils Sélection / Point / Ligne /
// Zone / Mesure, fiche de l'élément sélectionné (nature des murs, hauteurs,
// valeurs, verrou, commentaire, verdicts du moteur de règles), revue guidée,
// validation technique, règles PRO, versions (annuler, rétablir, jalon,
// historique). Toute écriture du plan passe par executerActionPlan ; la
// validation technique par validerTechniqueNiveau. Les analyses sont
// recalculées sur l'état courant à chaque version (analyserContraintes).
// Projet design, tâche 8 : « Que voulez-vous placer ? » (QuePlacer.jsx) choisit
// l'outil de dessin ; plus de défilement imbriqué dans le panneau de droite.
// Tâche 10a : sur téléphone (écran étroit), le plan des contraintes se consulte ;
// « Que voulez-vous placer ? » est remplacé par l'indication que le tracé se
// fait sur ordinateur (AvisOrdinateur). Sélection et Mesure restent.
// Tâche 10b : sur téléphone, « Que voulez-vous placer ? » revient, limité aux
// éléments posés en un point (pose au viseur, « Placer ici ») et au mur porteur
// (toucher un mur) ; même opération qu'à l'ordinateur (opAjout, opNatureMur).
// Projet plan-decoupe-premiers-retours, tâche 1 : `demande` { type: "placer",
// choix: "ENTRANCE", n } (bouton « Placer l'entrée » de la barre d'avancement)
// présélectionne l'élément dans « Que voulez-vous placer ? ».
// Correctif du 18/12/2026 : « Que voulez-vous placer ? », la revue et la
// validation technique sont des cibles d'action (etude/ciblesAction.mjs) ; la
// revue (et sa validation technique) revient à la place d'une fiche ouverte
// quand la barre d'avancement les vise.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../../supabase";
import { executerActionPlan, comparerVersionsPlan, lireHistoriquePlan } from "../../donnees/editionPlanDonnees.js";
import { lireVersion, lireVersionCourante } from "../../donnees/planDonnees.js";
import { lireValidationsNiveau, validerTechniqueNiveau } from "../../donnees/contraintesDonnees.js";
import { lireReglagesGammes, lireReglagesReglesPro } from "../../donnees/reglagesDonnees.js";
import { libelleEquipement } from "../vocabulaire.js";
import { GAMME_PAR_DEFAUT, LIBELLE_GAMME, analyserContraintes } from "../../contraintes/analyseContraintes.js";
import { derniereValidation } from "../../contraintes/validationNiveau.js";
import { OUTILS, opAjout, opDeplacer, opNatureMur, statutsMurs } from "../../contraintes/outilsSaisie.js";
import { MUR_PORTEUR, aidePlacer, nomChoix, outilPourChoix } from "./placer.js";
import { aideTelephone, outilTelephone } from "./viseur.js";
import QuePlacer from "./QuePlacer.jsx";
import PlanSaisie from "./PlanSaisie.jsx";
import InspecteurElement from "./InspecteurElement.jsx";
import RevueGuidee from "./RevueGuidee.jsx";
import BarreVersions from "./BarreVersions.jsx";
import { champStyle } from "./uiContraintes.jsx";
import AvisOrdinateur from "../AvisOrdinateur.jsx";
import BlocHauteursPieces from "./BlocHauteursPieces.jsx";
import { useEcranEtroit } from "../useEcranEtroit.js";
import { prendreDemande } from "../etude/demandesEtude.js";
import { CIBLES_ACTION } from "../etude/ciblesAction.js";
import { cibleAction, useOuvrirSiCible } from "../etude/atteindreCible.js";

const liste = (dict) => Object.entries(dict || {}).map(([id, x]) => ({ id, ...x }));

function Message({ T, s, m, onFermer, onRecharger }) {
  if (!m) return null;
  const refus = m.genre === "refus";
  return (
    <div role={refus ? "alert" : "status"} data-plan-v2-message={m.code || m.genre}
      style={{ ...(refus ? s.erreur : {}), fontSize: 13, padding: "8px 8px", borderRadius: 8, marginBottom: 8, background: refus ? s.etats.bloquant.fond : s.etats.succes.fond }}>
      {m.texte}{m.code ? ` (${m.code})` : ""}
      {m.conflit && <button type="button" onClick={onRecharger} style={{ ...s.bouton(), marginLeft: 8 }}>Recharger</button>}
      <button type="button" onClick={onFermer} aria-label="Fermer" style={{ ...s.boutonDiscret, marginLeft: 8 }}>✕</button>
    </div>
  );
}

export default function EcranContraintes({ T, s, etude, niveau, version, lectureSeule = false, onVersion, demande = null }) {
  const etat = version.etat;
  const [selection, setSelection] = useState(null);
  const [focus, setFocus] = useState(null);
  const [outil, setOutil] = useState("select");
  const [choix, setChoix] = useState(null); // ce qu'on place (type du référentiel ou MUR_PORTEUR)
  const [message, setMessage] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [histo, setHisto] = useState({ historique: [], erreur: null });
  const [validations, setValidations] = useState({ liste: [], erreur: null, enCours: false, derniere: null, message: null });
  const [reglages, setReglages] = useState({ gammes: null, pro: null, erreur: null });
  const [gamme, setGamme] = useState(GAMME_PAR_DEFAUT);
  const [consultee, setConsultee] = useState(null);
  const [difference, setDifference] = useState(null);
  const etroit = useEcranEtroit();
  // « Étape suivante » vers la validation technique ou la revue : la fiche ouverte laisse la place à la revue.
  useOuvrirSiCible([CIBLES_ACTION.validationTechnique, CIBLES_ACTION.revueContraintes], () => setSelection(null));

  const chargerHisto = useCallback(async () => setHisto(await lireHistoriquePlan(supabase, niveau.id)), [niveau.id]);
  const chargerValidations = useCallback(async () => {
    const r = await lireValidationsNiveau(supabase, niveau.id);
    setValidations((v) => ({ ...v, liste: r.validations || [], erreur: r.erreur }));
  }, [niveau.id]);
  useEffect(() => { chargerHisto(); }, [chargerHisto, version.version]);
  useEffect(() => { chargerValidations(); }, [chargerValidations]);
  useEffect(() => {
    let actif = true;
    Promise.all([lireReglagesGammes(supabase, etude.id), lireReglagesReglesPro(supabase, etude.id)]).then(([g, p]) => {
      if (actif) setReglages({ gammes: g.ligne?.config ?? null, pro: p.ligne?.reglages ?? {}, erreur: g.erreur || p.erreur || null });
    });
    return () => { actif = false; };
  }, [etude.id]);

  const etatAffiche = consultee?.etat || etat;
  const analyse = useMemo(() => analyserContraintes({ etat: etatAffiche, niveau, version: consultee?.ligne || version, validations: validations.liste,
    configGammes: reglages.gammes, gamme }), [etatAffiche, niveau, consultee, version, validations.liste, reglages.gammes, gamme]);
  const objets = useMemo(() => liste(etatAffiche.objects), [etatAffiche]);
  const contraintes = useMemo(() => liste(etatAffiche.constraints), [etatAffiche]);
  const statuts = useMemo(() => statutsMurs(contraintes), [contraintes]);
  const courante = histo.historique.find((h) => h.courante);
  const peutAnnuler = !!courante && courante.version === version.version && courante.peut_annuler;
  const peutRetablir = !!courante && courante.version === version.version && courante.peut_retablir;
  const ecritureBloquee = lectureSeule || enCours || !!consultee;

  // `nouvelId` : identifiant fixé d'avance de la contrainte créée (bloc « Hauteurs par pièce ») ; `selectionner` : ouvrir sa fiche.
  const executer = async (action, { operations = [], libelle = null, nouvelId, selectionner = true } = {}) => {
    if (ecritureBloquee) return null;
    setEnCours(true);
    const r = await executerActionPlan(supabase, { etudeId: etude.id, niveauId: niveau.id, versionBase: version.version, action, operations, libelle,
      ...(nouvelId ? { nouvelId: () => nouvelId } : {}) });
    setEnCours(false);
    if (r.erreur) {
      setMessage({ genre: "refus", texte: r.erreur, code: r.code, conflit: r.conflit, details: r.details });
      return r;
    }
    const texte = { annuler: "Modification annulée.", retablir: "Modification rétablie.", jalon: `Jalon « ${libelle} » enregistré.` }[action]
      || (r.creees.length ? `Contrainte ajoutée : ${libelleEquipement(r.etat.constraints[r.creees[0]]?.type) ?? ""}.` : "Modification enregistrée.");
    setMessage({ genre: "ok", texte: `${texte} Version ${r.version.version}.`, pose: action === "edition" && r.creees.length > 0 });
    if (r.creees.length && selectionner) setSelection(r.creees[0]);
    else if (selection && !r.etat.objects[selection] && !r.etat.constraints[selection]) setSelection(null);
    onVersion?.({ ...r.version, etat: r.etat });
    return r;
  };
  const onOps = (operations) => executer("edition", { operations });

  const recharger = async () => {
    const v = await lireVersionCourante(supabase, niveau.id);
    if (v.erreur || !v.version) { setMessage({ genre: "refus", texte: v.erreur || "Aucun plan pour ce niveau." }); return; }
    setMessage(null); setConsultee(null);
    onVersion?.(v.version);
    chargerValidations();
  };

  const valider = async (note) => {
    setValidations((v) => ({ ...v, enCours: true, message: null }));
    const r = await validerTechniqueNiveau(supabase, { etudeId: etude.id, niveauId: niveau.id, versionBase: version.version, note });
    if (r.conflit) setMessage({ genre: "refus", texte: r.erreur, code: "VERSION_CONFLICT", conflit: true });
    setValidations((v) => ({ ...v, enCours: false, derniere: r.validation, message: r.conflit ? null : r.erreur }));
    if (r.validation) chargerValidations();
  };

  const consulter = async (n) => {
    setDifference(null);
    if (!n) { setConsultee(null); return; }
    const r = await lireVersion(supabase, niveau.id, n);
    if (r.erreur || !r.version?.etat) { setMessage({ genre: "refus", texte: r.erreur || `Version ${n} illisible.` }); return; }
    setSelection(null); choisir(null);
    setConsultee({ numero: n, etat: r.version.etat, ligne: r.version });
  };
  const comparer = async (n) => {
    const r = await comparerVersionsPlan(supabase, niveau.id, n, version.version);
    if (r.erreur) setMessage({ genre: "refus", texte: r.erreur, code: r.code }); else setDifference(r.difference);
  };

  // Raccourcis : Ctrl+Z annuler, Ctrl+Maj+Z / Ctrl+Y rétablir (hors champs de saisie).
  useEffect(() => {
    const touche = (e) => {
      if (!(e.ctrlKey || e.metaKey) || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || "")) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey && peutAnnuler) { e.preventDefault(); executer("annuler"); }
      else if (((k === "z" && e.shiftKey) || k === "y") && peutRetablir) { e.preventDefault(); executer("retablir"); }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });

  // « Que voulez-vous placer ? » : le choix règle l'outil (point, ligne, zone, désigner un mur).
  const outilDe = (c) => (etroit ? outilTelephone(c) : outilPourChoix(c));
  const choisir = (c) => { setChoix(c); setOutil(c ? outilDe(c) || "select" : "select"); };
  const choisirOutil = (o) => { setOutil(o); if (o === "select" || o === "measure") setChoix(null); };
  useEffect(() => { if (etroit && choix) choisir(null); }, [etroit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (demande?.type !== "placer" || !demande.choix || lectureSeule || !prendreDemande(demande)) return;
    setSelection(null); choisir(demande.choix); // « Que voulez-vous placer ? » est amené en vue par la cible « placer-entree »
  }, [demande?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const designerMur = (id) => {
    if (etatAffiche.objects[id]?.element_type === "WALL") onOps([opNatureMur(id, "BEARING")]);
    else setMessage({ genre: "refus", texte: "Aucun mur à cet endroit : cliquez sur un mur du plan pour le déclarer porteur." });
  };
  const localiser = (id, repli = null) => {
    const cible = etatAffiche.objects[id] || etatAffiche.constraints[id]?.geometry ? id : repli || id;
    setSelection(id); setFocus({ id: cible, n: Date.now() });
  };
  const derniere = validations.derniere || derniereValidation(validations.liste, "TECHNICAL");

  const barreOutils = ["select", "measure"].map((o) => (
    <button key={o} type="button" title={OUTILS[o].aide} aria-pressed={outil === o} data-plan-v2-outil={o} onClick={() => choisirOutil(o)} style={s.choix(outil === o, true)}>{OUTILS[o].libelle}</button>
  ));
  const aide = choix && outil !== "select" && outil !== "measure" ? (etroit ? aideTelephone(choix) : aidePlacer(choix, outil)) : OUTILS[outil].aide;
  const viseur = etroit && choix && outil === "point" && !ecritureBloquee ? { s, nom: nomChoix(choix), message, desactive: enCours, peutAnnulerPose: peutAnnuler,
    onAnnulerPose: () => executer("annuler"), onSortir: () => { choisir(null); setMessage(null); } } : null;

  return (
    <div data-plan-v2-ecran-contraintes={niveau.id}>
      <BarreVersions T={T} s={s} version={version.version} peutAnnuler={peutAnnuler} peutRetablir={peutRetablir} enCours={enCours}
        lectureSeule={lectureSeule} onAction={(a, libelle) => ["annuler", "retablir", "jalon"].includes(a) && executer(a, { libelle })} historique={histo.historique}
        consultee={consultee?.numero} onConsulter={consulter} difference={difference} onComparer={comparer}/>
      {histo.erreur && <div style={{ ...s.erreur, fontSize: 12 }}>Historique illisible ({histo.erreur}).</div>}
      {reglages.erreur && <div style={{ ...s.erreur, fontSize: 12 }}>Réglages de l'étude illisibles ({reglages.erreur}) : valeurs par défaut.</div>}
      <Message T={T} s={s} m={message} onFermer={() => setMessage(null)} onRecharger={recharger}/>
      {!lectureSeule && !consultee && etroit && <AvisOrdinateur T={T} complement="Sur téléphone : les éléments posés en un point (au viseur) et le mur porteur."/>}
      <div {...cibleAction(CIBLES_ACTION.placerEntree)}>{!lectureSeule && !consultee && <QuePlacer T={T} s={s} choix={choix} outil={outil} onChoisir={choisir} onOutil={setOutil} onTerminer={() => choisir(null)}
        desactive={enCours} etroit={etroit}/>}</div>
      <div data-plan-v2-aide-outil={outil} style={{ fontSize: 12, color: T.textSub, marginBottom: 8 }}>{aide}
        <label style={{ marginLeft: 12 }}>Gamme des règles :{" "}
          <select aria-label="Gamme" value={gamme} onChange={(e) => setGamme(e.target.value)} style={{ ...champStyle(T), width: "auto", padding: "2px 8px" }}>
            {Object.entries(LIBELLE_GAMME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 560px", minWidth: 0 }}>
          <PlanSaisie T={T} objets={objets} contraintes={contraintes} selection={selection} onSelection={setSelection} outil={outil}
            onGeometrie={(g) => choix && choix !== MUR_PORTEUR && onOps([opAjout(choix, g)])} onDesigner={designerMur}
            onDeplacer={ecritureBloquee ? null : (id, p) => onOps([opDeplacer(id, p[0], p[1])])}
            statuts={statuts} cleCadrage={`${niveau.id}`} focus={focus} barreOutils={barreOutils} viseur={viseur}/>
        </div>
        <div data-plan-v2-panneau-droite="" style={{ flex: "0 1 400px", minWidth: 300 }}>
          {selection ? (
            <InspecteurElement T={T} s={s} etat={etatAffiche} id={selection} lectureSeule={ecritureBloquee} onOps={onOps}
              onSelection={localiser} onRetour={() => setSelection(null)} configGammes={reglages.gammes} gamme={gamme} niveau={niveau}/>
          ) : (
            <RevueGuidee T={T} s={s} etat={etatAffiche} analyse={analyse} lectureSeule={ecritureBloquee} onOps={onOps} localiser={localiser}
              reglagesPro={reglages.pro} niveau={niveau}
              validation={{ statut: analyse.statut, derniere, erreur: validations.message || validations.erreur, enCours: validations.enCours, onValider: valider }}/>
          )}
        </div>
      </div>
      <BlocHauteursPieces T={T} s={s} etat={etatAffiche} niveau={niveau} lectureSeule={lectureSeule || !!consultee} occupe={enCours}
        onExecuter={(operations, nouvelId) => executer("edition", { operations, nouvelId, selectionner: false })}/>
    </div>
  );
}
