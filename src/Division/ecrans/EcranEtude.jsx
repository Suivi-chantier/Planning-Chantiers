// ─────────────────────────────────────────────────────────────────────────────
// Espace « Profero Plan » — une étude ouverte. Depuis le 16/12/2026 (projet
// design-profero-plan, tâche 3, décision de François : « en onglets ») :
// en-tête compact (nom, bien ou opération, adresse, archivage), barre
// d'avancement et « Étape suivante » (etude/BarreAvancement.jsx, tâche 4),
// puis une barre d'onglets (etude/BarreOngletsEtude.jsx) et un seul contenu à la fois
// (etude/ContenuOngletEtude.jsx) : Niveaux (visite terrain du bien, bâtiments
// et niveaux), Plan (plan et import, contraintes), Relevé technique, Découpes,
// Usages, Exports. L'assistant IA est un panneau latéral repliable
// (etude/AssistantLateral.jsx), plein écran sur téléphone.
// Ce fichier garde l'état partagé par les onglets : versions des plans et
// statuts de la géométrie par niveau (relus à l'ouverture), niveaux de l'étude,
// niveau courant (le même d'un onglet à l'autre ; à l'ouverture, celui
// mémorisé, sinon le premier qui a un plan, sinon le premier). L'onglet, le
// sous-onglet du plan et le niveau sont mémorisés pour la session
// (ongletsEtude.mjs) : rouvrir l'étude ramène au même endroit.
// rattachement : libellé du bien ou de l'opération de l'étude ; retour :
// libellé du bien ou de l'opération choisi dans la liste (rattachementEtude.mjs).
// On n'efface jamais une étude : on l'archive (elle reste consultable avec
// « Afficher les études archivées »).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Archive, ArchiveRestore, Clock } from "lucide-react";
import { Icon } from "../../ui";
import { supabase } from "../../supabase";
import { archiverEtude } from "../donnees/etudesDonnees.js";
import { versionsCourantesEtude } from "../donnees/importDonnees.js";
import { statutsNiveauxEtude } from "../donnees/niveauxDonnees.js";
import { ETAPES_A_VENIR } from "./saisieNiveau.js";
import { stylesPlanV2 } from "./stylesPlanV2.js";
import { lirePosition, ecrirePosition, niveauParDefaut } from "./etude/ongletsEtude.js";
import { useNiveauxEtude } from "./etude/useNiveauxEtude.js";
import BarreOngletsEtude from "./etude/BarreOngletsEtude.jsx";
import ContenuOngletEtude from "./etude/ContenuOngletEtude.jsx";
import AssistantLateral, { LARGEUR_ASSISTANT } from "./etude/AssistantLateral.jsx";
import { AvancementEtude } from "./etude/BarreAvancement.jsx";
import { demanderCible } from "./etude/atteindreCible.js";

const dateFr = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
const stockageSession = () => { try { return window.sessionStorage; } catch { return null; } };
const largeurFenetre = () => (typeof window === "undefined" ? 1440 : window.innerWidth);

export default function EcranEtude({ T, acc, role = null, etudeInitiale, rattachement = "", retour = "", onRetour }) {
  const s = stylesPlanV2(T, acc);
  const [etude, setEtude] = useState(etudeInitiale);
  const [archivage, setArchivage] = useState({ enCours: false, erreur: null });
  const archivee = !!etude.archivee_le;
  const [position] = useState(() => lirePosition(stockageSession(), etudeInitiale.id));
  const [onglet, setOnglet] = useState(position.onglet);
  const [vuePlan, setVuePlan] = useState(position.vuePlan);
  const [assistant, setAssistant] = useState({ ouvert: false, monte: false });
  const [largeur, setLargeur] = useState(largeurFenetre);
  const [plans, setPlans] = useState({ charge: false, parNiveau: {}, erreur: null });
  const [niveauxEtude, setNiveauxEtude] = useState({ charge: false, liste: [], batiments: [], erreur: null });
  const [niveauOuvert, setNiveauOuvert] = useState(null); // niveau courant des onglets
  const [statuts, setStatuts] = useState({ charge: false, parNiveau: {}, erreur: null }); // validation de la géométrie par niveau
  const [rafraichir, setRafraichir] = useState(0);
  const [appliquees, setAppliquees] = useState(0); // actions de l'assistant appliquées : plan relu
  const [revisionPlan, setRevisionPlan] = useState(0); // plan modifié depuis le relevé technique : il est relu
  const [fichierPropose, setFichierPropose] = useState(null); // { niveauId, fichier, pdf } : DXF (et PDF iMapper) de la visite à importer
  const [demande, setDemande] = useState(null); // action demandée par la barre d'avancement (etude/demandesEtude.js)
  const niveaux = useRef(null);
  const plansRef = useRef(plans);
  const auto = useRef(false);

  useEffect(() => {
    const maj = () => setLargeur(largeurFenetre());
    window.addEventListener("resize", maj);
    return () => window.removeEventListener("resize", maj);
  }, []);
  useEffect(() => { ecrirePosition(stockageSession(), etude.id, { onglet, vuePlan, niveauId: niveauOuvert?.id ?? null }); }, [etude.id, onglet, vuePlan, niveauOuvert?.id]);

  // Niveau courant à l'ouverture (une seule fois, quand les niveaux ET les
  // versions sont lus, dans n'importe quel ordre) : mémorisé, sinon le premier
  // qui a un plan, sinon le premier.
  const ouvrirPremier = useCallback(() => {
    const p = plansRef.current;
    if (auto.current || !niveaux.current || !p.charge) return;
    auto.current = true;
    const n = niveauParDefaut(niveaux.current, p.parNiveau, position.niveauId);
    if (n) setNiveauOuvert(n);
  }, [position.niveauId]);
  useEffect(() => {
    let actif = true;
    versionsCourantesEtude(supabase, etude.id).then((r) => {
      if (!actif) return;
      plansRef.current = { charge: true, parNiveau: r.parNiveau, erreur: r.erreur };
      setPlans(plansRef.current);
      ouvrirPremier();
    });
    statutsNiveauxEtude(supabase, etude.id).then((r) => { if (actif) setStatuts({ charge: true, parNiveau: r.parNiveau, erreur: r.erreur }); });
    return () => { actif = false; };
  }, [etude.id, ouvrirPremier]);
  const statutNiveau = useCallback((niveauId, st) => setStatuts((x) => ({ ...x, parNiveau: { ...x.parNiveau, [niveauId]: st } })), []);
  const niveauModifie = useCallback((n) => { setNiveauOuvert(n); setRafraichir((x) => x + 1); }, []);
  // Niveaux lus (par l'écran ou par le tableau des niveaux après une modification).
  const niveauxCharges = useCallback((liste, batiments) => {
    niveaux.current = liste;
    setNiveauxEtude((x) => ({ charge: true, liste, batiments: batiments || x.batiments, erreur: null }));
    // Valeurs du niveau courant à jour (HSP…) ; un niveau est choisi d'office dès qu'il en existe un.
    setNiveauOuvert((o) => (o && liste.find((x) => x.id === o.id)) || (auto.current ? niveauParDefaut(liste, plansRef.current.parNiveau) : null));
    ouvrirPremier();
  }, [ouvrirPremier]);
  const niveauxIllisibles = useCallback((erreur) => setNiveauxEtude((x) => ({ ...x, charge: true, erreur })), []);
  useNiveauxEtude(etude.id, rafraichir, niveauxCharges, niveauxIllisibles);
  const actionAppliquee = useCallback(() => { setAppliquees((x) => x + 1); setRafraichir((x) => x + 1); }, []);
  const versionEnregistree = (niveauId, version) => {
    plansRef.current = { ...plansRef.current, parNiveau: { ...plansRef.current.parNiveau, [niveauId]: version } };
    setPlans(plansRef.current);
  };
  const ouvrirPlan = (n) => { setNiveauOuvert(n); setVuePlan("plan"); setOnglet("plan"); };
  // Barre d'avancement (« Étape suivante », étapes, bouton d'un blocage) : onglet, sous-onglet du plan, niveau où agir et `demande` à l'arrivée,
  // puis l'élément d'action (`action`) est amené en vue, ouvert, mis en évidence (etude/atteindreCible.js) : un clic n'est jamais sans effet visible.
  const allerA = ({ onglet: o, vuePlan: v = null, niveauId = null, demande: d = null, action = null }) => {
    const n = (niveaux.current || []).find((x) => x.id === niveauId); if (n) setNiveauOuvert(n); if (v) setVuePlan(v); setOnglet(o);
    if (d) setDemande({ ...d, niveauId: n?.id ?? niveauOuvert?.id ?? null, n: Date.now() });
    demanderCible(action); };
  // « Importer le plan de la visite » : ouvre l'onglet Plan du niveau avec le DXF (et le PDF iMapper de la visite, s'il y en a un) présélectionnés.
  const importerPlanVisite = useCallback((niveauId, fichier, pdf = null) => {
    const n = (niveaux.current || []).find((x) => x.id === niveauId);
    if (!n) return;
    setFichierPropose({ niveauId, fichier, pdf });
    setNiveauOuvert(n);
    setVuePlan("plan");
    setOnglet("plan");
  }, []);
  const cible = rattachement ? ` · ${rattachement}` : "";
  const versionReleve = (niveauId, version) => { versionEnregistree(niveauId, version); setRevisionPlan((r) => r + 1); };

  const basculerArchive = async () => {
    const question = archivee
      ? `Ressortir l'étude « ${etude.nom} » des archives ?`
      : `Archiver l'étude « ${etude.nom} » ?\nRien n'est supprimé : elle disparaît de la liste des études en cours et reste consultable avec « Afficher les études archivées ».`;
    if (!window.confirm(question)) return;
    setArchivage({ enCours: true, erreur: null });
    const r = await archiverEtude(supabase, etude.id, !archivee);
    if (r.erreur) { setArchivage({ enCours: false, erreur: `${archivee ? "Désarchivage" : "Archivage"} impossible : ${r.erreur}` }); return; }
    setEtude(r.etude);
    setArchivage({ enCours: false, erreur: null });
  };

  // Assistant : plein écran sur téléphone ; à droite sur grand écran, l'étude se décale pour rester lisible à côté.
  const pleinEcran = largeur < 760;
  const decalage = assistant.ouvert && !pleinEcran ? Math.max(0, Math.round(LARGEUR_ASSISTANT - (largeur - 1000) / 2 + 8)) : 0;

  return (
    <div data-plan-etude={etude.id} style={{ paddingRight: decalage }}>
      <div style={{ ...s.card, padding: "8px 16px" }} data-plan-etude-entete="">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <button onClick={onRetour} style={{ ...s.boutonDiscret, display: "inline-flex", alignItems: "center", gap: 4 }}><Icon as={ArrowLeft} size={13}/> Toutes les études{retour ? ` — ${retour}` : ""}</button>
          <button onClick={basculerArchive} disabled={archivage.enCours} style={s.boutonDiscret}>
            <Icon as={archivee ? ArchiveRestore : Archive} size={12}/> {archivage.enCours ? "…" : archivee ? "Ressortir des archives" : "Archiver l'étude"}
          </button>
        </div>
        <div style={{ marginTop: 8, minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2 }}>{etude.nom}</div>
          <div style={{ fontSize: 13, color: T.textSub, marginTop: 2 }}>
            Étude{cible} · Adresse : {etude.adresse ? etude.adresse : <span style={s.inconnu}>non renseignée</span>} · créée le {dateFr(etude.created_at)}
            {archivee && <span style={{ fontWeight: 700 }}> · <Icon as={Archive} size={12}/> archivée le {dateFr(etude.archivee_le)} (consultation seule)</span>}
          </div>
          {etude.notes && <div style={{ fontSize: 13, color: T.textSub, marginTop: 4, whiteSpace: "pre-wrap" }}>{etude.notes}</div>}
        </div>
        {archivage.erreur && <div style={{ ...s.erreur, marginTop: 8 }}>{archivage.erreur}</div>}
      </div>
      <AvancementEtude T={T} s={s} etudeId={etude.id} niveaux={niveauxEtude} plans={plans} statuts={statuts} etroit={pleinEcran}
        cle={`${onglet}:${rafraichir}:${revisionPlan}:${appliquees}`} onAller={allerA}/>
      <BarreOngletsEtude T={T} s={s} onglet={onglet} onChoisir={setOnglet} assistantOuvert={assistant.ouvert}
        onAssistant={() => setAssistant((a) => ({ ouvert: !a.ouvert, monte: true }))}/>
      <ContenuOngletEtude T={T} acc={acc} s={s} onglet={onglet} onAller={setOnglet} etude={etude} archivee={archivee}
        plans={plans} statuts={statuts} rafraichir={rafraichir} revisionPlan={revisionPlan} appliquees={appliquees} fichierPropose={fichierPropose} demande={demande}
        niveauxEtude={niveauxEtude} niveauOuvert={niveauOuvert} onChoisirNiveau={setNiveauOuvert} vuePlan={vuePlan} onVuePlan={setVuePlan}
        onRepris={() => { setNiveauOuvert(null); setRafraichir((x) => x + 1); }} onImporterPlan={importerPlanVisite}
        onOuvrirPlan={ouvrirPlan} onNiveauxCharges={niveauxCharges}
        onVersion={versionEnregistree} onNiveauModifie={niveauModifie} onStatut={statutNiveau} onVersionReleve={versionReleve}/>

      {assistant.monte && (
        <AssistantLateral T={T} s={s} role={role} etude={etude} niveauOuvert={niveauOuvert} lectureSeule={archivee} onEtudeModifiee={actionAppliquee}
          ouvert={assistant.ouvert} pleinEcran={pleinEcran} onFermer={() => setAssistant((a) => ({ ...a, ouvert: false }))}/>
      )}

      {ETAPES_A_VENIR.length > 0 && <div style={s.card}>
        <div style={s.titre}>Étapes suivantes de l'étude</div>
        <div style={{ fontSize: 13, color: T.textSub, marginBottom: 8 }}>
          Ces étapes ne sont pas encore disponibles dans l'application : elles arrivent au fil des prochaines mises à jour.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {ETAPES_A_VENIR.map((e) => (
            <div key={e.cle} data-plan-v2-etape-a-venir={e.cle}
              style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 12px", border: `1px dashed ${T.border}`, borderRadius: 12, color: T.textSub }}>
              <Icon as={Clock} size={15} style={{ marginTop: 2, flexShrink: 0 }}/>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{e.titre} <span style={{ fontWeight: 600, fontSize: 12, marginLeft: 8, padding: "1px 8px", borderRadius: 999, border: `1px solid ${T.border}` }}>à venir</span></div>
                <div style={{ fontSize: 13 }}>{e.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>}
    </div>
  );
}
