// ─────────────────────────────────────────────────────────────────────────────
// Espace « Profero Plan » — une étude ouverte : en-tête (nom, adresse, notes),
// archivage, bâtiments et niveaux (BlocBatiments), plan d'un niveau
// (import du relevé iMapper et affichage : plan/PanneauPlan ; niveau actif,
// validation de la géométrie, sortie paramétrique : plan/BlocNiveauPlan),
// assistant IA (assistant/PanneauAssistant), étapes à venir.
// À l'ouverture, la version courante du plan de chaque niveau est relue ; le
// premier niveau qui a un plan s'affiche directement.
// Étude d'un bien (avant l'achat) ou d'un chantier issu d'un bien : carte
// « Visite terrain du bien » (BlocRepriseVisite) pour reprendre la visite.
// On n'efface jamais une étude : on l'archive (elle reste consultable avec
// « Afficher les études archivées »).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Archive, ArchiveRestore, Clock, Lock } from "lucide-react";
import { Icon } from "../../ui";
import { supabase } from "../../supabase";
import { archiverEtude } from "../donnees/etudesDonnees.js";
import { versionsCourantesEtude } from "../donnees/importDonnees.js";
import { statutsNiveauxEtude } from "../donnees/niveauxDonnees.js";
import { ETAPES_A_VENIR } from "./saisieNiveau.js";
import { stylesPlanV2 } from "./stylesPlanV2.js";
import BlocBatiments from "./BlocBatiments.jsx";
import PanneauPlan from "./plan/PanneauPlan.jsx";
import PanneauAssistant from "./assistant/PanneauAssistant.jsx";
import { peutUtiliserAssistant } from "../assistant/protocole.mjs";
import PanneauReleve from "./releve/PanneauReleve.jsx";
import BlocRepriseVisite from "./BlocRepriseVisite.jsx";
import { libelleBien } from "../visite/repriseVisite.js";

const dateFr = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");

export default function EcranEtude({ T, acc, role = null, etudeInitiale, chantier, bien = null, onRetour }) {
  const s = stylesPlanV2(T, acc);
  const [etude, setEtude] = useState(etudeInitiale);
  const [archivage, setArchivage] = useState({ enCours: false, erreur: null });
  const archivee = !!etude.archivee_le;
  const [plans, setPlans] = useState({ charge: false, parNiveau: {}, erreur: null });
  const [niveauOuvert, setNiveauOuvert] = useState(null);
  const [statuts, setStatuts] = useState({ charge: false, parNiveau: {}, erreur: null }); // validation de la géométrie par niveau
  const [rafraichir, setRafraichir] = useState(0);
  const [appliquees, setAppliquees] = useState(0); // actions de l'assistant appliquées : plan relu
  const [revisionPlan, setRevisionPlan] = useState(0); // plan modifié depuis le relevé technique : il est relu
  const [fichierPropose, setFichierPropose] = useState(null); // { niveauId, fichier } : DXF de la visite à importer
  const niveaux = useRef(null);
  const plansRef = useRef(plans);
  const auto = useRef(false);

  // Ouverture automatique du premier niveau qui a un plan (une seule fois,
  // quand les niveaux ET les versions sont lus, dans n'importe quel ordre).
  const ouvrirPremier = useCallback(() => {
    const p = plansRef.current;
    if (auto.current || !niveaux.current || !p.charge) return;
    auto.current = true;
    const n = niveaux.current.find((x) => p.parNiveau[x.id]);
    if (n) setNiveauOuvert(n);
  }, []);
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
  const niveauxCharges = useCallback((liste) => {
    niveaux.current = liste;
    setNiveauOuvert((o) => (o ? liste.find((x) => x.id === o.id) || null : o)); // valeurs du niveau à jour (HSP…)
    ouvrirPremier();
  }, [ouvrirPremier]);
  const actionAppliquee = useCallback(() => { setAppliquees((x) => x + 1); setRafraichir((x) => x + 1); }, []);
  const versionEnregistree = (niveauId, version) => {
    plansRef.current = { ...plansRef.current, parNiveau: { ...plansRef.current.parNiveau, [niveauId]: version } };
    setPlans(plansRef.current);
  };

  // « Importer le plan de la visite » : ouvre le plan du niveau avec le DXF présélectionné.
  const importerPlanVisite = useCallback((niveauId, fichier) => {
    const n = (niveaux.current || []).find((x) => x.id === niveauId);
    if (!n) return;
    setFichierPropose({ niveauId, fichier });
    setNiveauOuvert(n);
  }, []);
  const cible = chantier?.nom ? ` · chantier « ${chantier.nom} »` : bien ? ` · bien « ${libelleBien(bien)} » (avant achat)` : "";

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

  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <button onClick={onRetour} style={s.bouton()}><Icon as={ArrowLeft} size={14}/> Toutes les études{chantier?.nom ? ` de « ${chantier.nom} »` : bien ? ` du bien « ${libelleBien(bien)} »` : ""}</button>
      </div>

      <div style={s.card}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>
              Étude{cible}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{etude.nom}</div>
            <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 4 }}>
              Adresse : {etude.adresse ? etude.adresse : <span style={s.inconnu}>non renseignée</span>} · créée le {dateFr(etude.created_at)}
            </div>
            {etude.notes && <div style={{ fontSize: 13, color: T.textSub, marginTop: 6, whiteSpace: "pre-wrap" }}>{etude.notes}</div>}
            {archivee && (
              <div style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: T.textSub }}>
                <Icon as={Archive} size={12}/> Étude archivée le {dateFr(etude.archivee_le)}.
              </div>
            )}
          </div>
          <button onClick={basculerArchive} disabled={archivage.enCours} style={s.boutonDiscret}>
            <Icon as={archivee ? ArchiveRestore : Archive} size={12}/> {archivage.enCours ? "…" : archivee ? "Ressortir des archives" : "Archiver l'étude"}
          </button>
        </div>
        {archivage.erreur && <div style={{ ...s.erreur, marginTop: 8 }}>{archivage.erreur}</div>}
      </div>

      <BlocRepriseVisite T={T} s={s} etude={etude} chantier={chantier} lectureSeule={archivee} revision={`${rafraichir}:${Object.keys(plans.parNiveau).length}`}
        onRepris={() => { setNiveauOuvert(null); setRafraichir((x) => x + 1); }} onImporterPlan={importerPlanVisite}/>

      <BlocBatiments T={T} acc={acc} etudeId={etude.id} lectureSeule={archivee} plans={plans} statuts={statuts} rafraichir={rafraichir}
        niveauOuvertId={niveauOuvert?.id || null} onOuvrirPlan={setNiveauOuvert} onNiveauxCharges={niveauxCharges}/>

      {plans.erreur && <div style={{ ...s.card, ...s.erreur }}>Versions des plans illisibles ({plans.erreur}) : l'état des plans par niveau est inconnu.</div>}

      {niveauOuvert && (
        <div style={s.card} data-plan-v2-plan-ouvert={niveauOuvert.id}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={s.titre}>Plan du niveau « {niveauOuvert.libelle} »</div>
            <button onClick={() => setNiveauOuvert(null)} style={s.boutonDiscret}>Fermer le plan</button>
          </div>
          <PanneauPlan key={`${niveauOuvert.id}:${revisionPlan}:${appliquees}`} T={T} s={s} etude={etude} niveau={niveauOuvert} lectureSeule={archivee} onVersion={versionEnregistree}
            onNiveauModifie={niveauModifie} onStatut={statutNiveau}
            fichierPropose={fichierPropose?.niveauId === niveauOuvert.id ? fichierPropose.fichier : null}/>
        </div>
      )}

      {niveauOuvert && (
        <div style={s.card} data-plan-v2-releve={niveauOuvert.id}>
          <div style={s.titre}>Relevé technique du niveau « {niveauOuvert.libelle} »</div>
          <PanneauReleve key={niveauOuvert.id} T={T} s={s} etude={etude} niveau={niveauOuvert} lectureSeule={archivee} onVersionPlan={versionReleve}
            revision={JSON.stringify(statuts.parNiveau[niveauOuvert.id] ?? null)}/>
        </div>
      )}

      <div style={s.card}>
        <div style={s.titre}>Assistant IA</div>
        {peutUtiliserAssistant(role)
          ? <PanneauAssistant T={T} s={s} etude={etude} niveauOuvert={niveauOuvert} lectureSeule={archivee} onEtudeModifiee={actionAppliquee}/>
          : (
            <div data-plan-v2-assistant-reserve style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", border: `1px dashed ${T.border}`, borderRadius: 12, color: T.textSub, fontSize: 13 }}>
              <Icon as={Lock} size={15} style={{ marginTop: 2, flexShrink: 0 }}/>
              <div>
                <div style={{ fontWeight: 700, color: T.text }}>L'assistant IA est réservé aux administrateurs et conducteurs.</div>
                <div style={{ marginTop: 2 }}>Tout le reste de l'étude reste utilisable. Pour une question à l'assistant, demandez à un conducteur de travaux ou à un administrateur.</div>
              </div>
            </div>
          )}
      </div>

      {ETAPES_A_VENIR.length > 0 && <div style={s.card}>
        <div style={s.titre}>Étapes suivantes de l'étude</div>
        <div style={{ fontSize: 12.5, color: T.textSub, marginBottom: 10 }}>
          Ces étapes ne sont pas encore disponibles dans l'application : elles arrivent au fil des prochaines mises à jour.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {ETAPES_A_VENIR.map((e) => (
            <div key={e.cle} data-plan-v2-etape-a-venir={e.cle}
              style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", border: `1px dashed ${T.border}`, borderRadius: 12, color: T.textMuted }}>
              <Icon as={Clock} size={15} style={{ marginTop: 2, flexShrink: 0 }}/>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{e.titre} <span style={{ fontWeight: 600, fontSize: 11.5, marginLeft: 6, padding: "1px 8px", borderRadius: 999, border: `1px solid ${T.border}` }}>à venir</span></div>
                <div style={{ fontSize: 12.5 }}>{e.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>}
    </>
  );
}
