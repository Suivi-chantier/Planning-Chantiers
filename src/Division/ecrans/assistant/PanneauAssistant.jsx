// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — panneau « Assistant IA » d'une étude (tâche 17), repris du
// panneau de Profero Plan (features/assistant/AssistantPanel.tsx).
//
// L'assistant lit l'étude par des outils et PROPOSE des actions ; il n'écrit
// jamais rien : une action n'est appliquée qu'après un clic sur « Confirmer »,
// par les fonctions existantes de l'application (assistant/conversation.js).
// Compteur du jour par étude (appels, jetons, coût) et refus clair quand le
// plafond est atteint. Contexte transmis : le niveau dont le plan est ouvert,
// avec les noms lisibles de ses pièces (les mêmes que sur le plan, « Pièce N »
// du PDF iMapper compris) ; à l'affichage, tout identifiant de pièce resté dans
// une réponse ou une carte d'action est remplacé par ce nom (17/12/2026).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../supabase";
import { chargerAssistant, chargerNomsPiecesNiveau, deciderActionAssistant, poserQuestion } from "../../assistant/conversation.js";
import { appelerModele } from "../../assistant/appelModele.js";
import { compteurJour, MODELE, RACCOURCIS, REGLAGES } from "../../assistant/assistant.js";
import { lancerGenerateur } from "../decoupes/lancerGenerateur.js";
import { lancerModeB } from "../modeB/lancerModeB.js";
import { lancerUsages } from "../usages/lancerUsages.js";
import { Alerte } from "../decoupes/elements.jsx";
import MessageAssistant from "./MessageAssistant.jsx";
import DetailsTechniques from "../DetailsTechniques.jsx";

const DEPS = { client: supabase, appelerModele, lancerGenerateur, lancerModeB, lancerUsages };

export default function PanneauAssistant({ T, s, etude, niveauOuvert = null, lectureSeule = false, onEtudeModifiee, deps = DEPS }) {
  const [etat, setEtat] = useState({ charge: false, limites: null, conso: null, conversation: null, actions: [], erreur: null });
  const [texte, setTexte] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState(null); // { message, plafond }
  const fin = useRef(null);
  const actif = useRef(true);
  useEffect(() => () => { actif.current = false; }, []);

  const recharger = useCallback(async (garderConversation) => {
    const r = await chargerAssistant(deps.client, etude.id);
    if (!actif.current) return;
    setEtat((x) => ({ ...r, charge: true, conversation: garderConversation === undefined ? r.conversation : garderConversation,
      actions: garderConversation === null ? [] : r.actions }));
  }, [deps, etude.id]);
  useEffect(() => { recharger(); }, [recharger]);
  // Noms des pièces du niveau ouvert (contexte du modèle et affichage), relus avant chaque question.
  const [nomsNiveau, setNomsNiveau] = useState(null);
  const niveauId = niveauOuvert?.id || null;
  const chargerNoms = useCallback(async () => {
    const n = await chargerNomsPiecesNiveau(deps, { etudeId: etude.id, niveauId });
    if (actif.current) setNomsNiveau(n);
    return n;
  }, [deps, etude.id, niveauId]);
  useEffect(() => { chargerNoms(); }, [chargerNoms]);
  const nbMessages = etat.conversation?.messages?.length || 0;
  useEffect(() => { fin.current?.scrollIntoView?.({ block: "nearest" }); }, [nbMessages]);

  const ui = { level_id: niveauOuvert?.id || null, variant_id: null, space: "plan", mode: null };
  const envoyer = async (q) => {
    if (!q.trim() || occupe) return;
    setOccupe(true); setRefus(null);
    const n = await chargerNoms();
    const r = await poserQuestion(deps, { etude, conversation: etat.conversation, question: q, ui, limites: etat.limites,
      pieces: n.niveauId === ui.level_id ? n.pieces : null });
    if (!actif.current) return;
    if (r.erreur) setRefus({ message: r.erreur, plafond: r.plafond });
    else setTexte("");
    setEtat((x) => ({ ...x, conversation: r.conversation, actions: [...x.actions, ...r.actions] }));
    await recharger(r.conversation);
    setOccupe(false);
  };
  const decider = async (a, confirmer) => {
    setOccupe(true); setRefus(null);
    const r = await deciderActionAssistant(deps, { etude, action: a, confirmer });
    if (!actif.current) return;
    if (r.erreur) setRefus({ message: r.erreur, plafond: false });
    if (r.action) setEtat((x) => ({ ...x, actions: x.actions.map((y) => (y.id === a.id ? r.action : y)) }));
    if (r.action?.statut === "CONFIRMED") { onEtudeModifiee?.(r.action); chargerNoms(); }
    setOccupe(false);
  };

  const cpt = etat.limites ? compteurJour(etat.conso, etat.limites) : null;
  const messages = etat.conversation?.messages || [];
  // Table des noms pour chaque message : seulement si sa question portait sur le niveau ouvert (identifiants propres à un plan).
  const nomsPour = (levelId) => (nomsNiveau && levelId && levelId === nomsNiveau.niveauId ? nomsNiveau.table : null);
  let niveauQuestion = null;
  const niveauxMessages = messages.map((m) => { if (m.role === "user") niveauQuestion = m.ui?.level_id || null; return niveauQuestion; });
  return (
    <div data-plan-v2-assistant={etude.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, fontWeight: 700 }}>Assistant de l'étude</span>
        <button type="button" style={s.boutonDiscret} disabled={occupe} onClick={() => recharger(null)}>Nouvelle conversation</button>
      </div>
      {cpt && (
        <div data-plan-v2-compteur-ia={cpt.atteint ? "atteint" : "ok"} style={{ fontSize: 12, color: T.textSub }}>
          Utilisation du jour pour cette étude : <b>{cpt.appels}</b> appels
          <DetailsTechniques T={T}>
            <div>Modèle : Claude · {MODELE}</div>
            <div>Jetons : {cpt.jetons} · coût : {cpt.cout}{etat.limites.propresEtude ? " (plafonds propres à l'étude)" : " (plafonds par défaut)"}</div>
          </DetailsTechniques>
        </div>
      )}
      {cpt?.atteint && <Alerte genre="bloquant" titre="Plafond du jour atteint">L'assistant ne répond plus aujourd'hui pour cette étude. Il sera de nouveau disponible demain.</Alerte>}
      {etat.erreur && <div style={s.erreur}>Assistant : lecture incomplète ({etat.erreur}).</div>}
      <div style={{ fontSize: 12, color: T.textSub }}>
        L'assistant s'appuie uniquement sur les résultats des moteurs de l'application. Il ne certifie ni conformité ni faisabilité ;
        aucune modification n'est appliquée sans votre confirmation.
      </div>
      <div data-plan-v2-journal-assistant="" style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 640, overflowY: "auto" }}>
        {!etat.charge ? <div style={s.vide}>Chargement…</div>
          : !messages.length ? <div style={s.vide}>Posez une question ou choisissez un raccourci. Contexte transmis : {niveauOuvert ? `niveau « ${niveauOuvert.libelle} »` : "aucun niveau ouvert"}.</div>
            : messages.map((m, i) => <MessageAssistant key={i} T={T} s={s} m={m} actions={etat.actions} occupe={occupe} lectureSeule={lectureSeule} onDecider={decider}
              niveauId={niveauxMessages[i]} nomsPour={nomsPour}/>)}
        {occupe && <div style={s.vide}>L'assistant travaille…</div>}
        <div ref={fin}/>
      </div>
      {refus && <Alerte genre="bloquant" titre={refus.plafond ? "Plafond atteint" : null} data-plan-v2-refus-assistant="">{refus.message}</Alerte>}
      {!lectureSeule && (<>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {RACCOURCIS.map((r) => <button key={r.libelle} type="button" style={s.boutonDiscret} disabled={occupe} onClick={() => envoyer(r.texte)}>{r.libelle}</button>)}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
          <textarea aria-label="Question à l'assistant" rows={2} value={texte} maxLength={REGLAGES.maxCaracteresQuestion} style={{ ...s.input, flex: 1, resize: "vertical" }}
            onChange={(e) => setTexte(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); envoyer(texte); } }}/>
          <button type="button" disabled={occupe || !texte.trim()} onClick={() => envoyer(texte)} style={s.boutonPrincipal(!occupe && !!texte.trim())} data-plan-v2-envoyer="">{occupe ? "…" : "Envoyer"}</button>
        </div>
      </>)}
      {lectureSeule && <div style={{ fontSize: 13, color: T.textSub }}>Étude archivée : consultation seule.</div>}
    </div>
  );
}
