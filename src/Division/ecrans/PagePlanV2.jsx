// ─────────────────────────────────────────────────────────────────────────────
// Espace « Profero Plan » (projet docs/projets/division-batiments.md ; page
// d'abord livrée sous le nom « Plan v2 » dans le menu de Rénovation, tâche 4).
// Depuis le 10/12/2026 (décision de François), c'est un espace du portail,
// ouvert aux rôles du bureau (ROLES_PROFERO_PLAN de src/constants.js) et rendu
// par la coquille src/Division/EspaceProferoPlan.jsx — plus par le menu Rénovation.
//
// Étude de préfaisabilité de la division d'un bâtiment existant en logements :
// choix d'un bien ou d'une opération, liste de ses études, création d'une
// étude, puis (EcranEtude) bâtiments, niveaux, plan, relevé technique,
// contraintes, découpes, usages, assistant IA et exports.
//
// Depuis le 16/12/2026 (François, visite-terrain-plan-decoupe, tâche 5a) : une étude est rattachée à un BIEN du Stock de biens de Profero
// Invest (avant l'achat) OU à une OPÉRATION de Rénovation (l'immeuble), plus
// jamais à un chantier (un chantier = un logement). Quand un bien est devenu une
// opération (operations.invest_bien_id), l'étude du bien s'affiche aussi depuis
// l'opération, et inversement : rien n'est recopié. Choix du bien ou de
// l'opération (17/12/2026, premiers retours, tâche 3) : écran de recherche
// recherche/EcranRecherche.jsx ; « Changer » y ramène, filtres gardés.
// Écritures : uniquement dans les tables division_* via src/Division/donnees/
// (contrôlé par scripts/verif-division-page.mjs). Les opérations sont lues par
// la coquille (liste reçue en paramètre), les biens et les liens bien ↔
// opération par ../visite/lectureVisiteBien.js (lecture seule).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, FolderOpen, Archive, ArrowLeft } from "lucide-react";
import { getBranchAccent } from "../../constants";
import { Icon } from "../../ui";
import { MobileHero, HERO } from "../../mobileUI";
import { supabase } from "../../supabase";
import { listerEtudesBien, listerEtudesOperation, creerEtudeBien, creerEtudeOperation } from "../donnees/etudesDonnees.js";
import { listerBiensPourPlan, bienDeOperation, operationsDuBien } from "../visite/lectureVisiteBien.js";
import { fusionnerEtudes, nomEtudeBien, adresseBien } from "../visite/repriseVisite.js";
import { lireDemandePlanBien, effacerDemandePlanBien } from "../../espacesPortail.mjs";
import {
  GROUPE_BIENS, GROUPE_OPERATIONS, lireRattachement, valeurRattachement, rattachementDeLEtude, libelleRattachement, memeRattachement, ciblesEtudes,
} from "./rattachementEtude.js";
import { FILTRES_VIDES } from "./rechercheRattachement.js";
import { stylesPlanV2 } from "./stylesPlanV2.js";
import EcranEtude from "./EcranEtude.jsx";
import EcranRecherche from "./recherche/EcranRecherche.jsx";
import { useDonneesRecherche } from "./recherche/useDonneesRecherche.js";

const dateFr = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
const FORM_VIDE = { nom: "", adresse: "", notes: "" };
const stockageSession = () => { try { return window.sessionStorage; } catch { return null; } };

// acc : couleurs d'accent imposées par la coquille (vert adapté au thème) ;
// operations : opérations non archivées (lues par la coquille) ;
// role : rôle de l'utilisateur (l'assistant IA est réservé à certains rôles).
export default function PagePlanV2({ T, branch = "plan", acc: accImpose = null, operations = [], role = null }) {
  const acc = accImpose || getBranchAccent(branch);
  const s = stylesPlanV2(T, acc);
  // Ouverture depuis la fiche d'un bien (« Étudier la découpe dans Profero Plan ») : lue une fois, puis effacée.
  const [bienDemande] = useState(() => lireDemandePlanBien(stockageSession()));
  useEffect(() => { effacerDemandePlanBien(stockageSession()); }, []);
  const [valeur, setValeur] = useState(() => (bienDemande ? valeurRattachement("bien", bienDemande) : ""));
  const [demandeIntrouvable, setDemandeIntrouvable] = useState(false);
  const [avecArchivees, setAvecArchivees] = useState(false);
  const [etudes, setEtudes] = useState({ charge: false, liste: [], erreur: null, notes: [] });
  const [form, setForm] = useState(null);
  const [envoi, setEnvoi] = useState({ enCours: false, erreur: null });
  const [etudeOuverte, setEtudeOuverte] = useState(null);
  const [filtres, setFiltres] = useState(FILTRES_VIDES);
  const donneesRecherche = useDonneesRecherche();

  // Biens Invest non archivés, avec les droits de l'utilisateur (un compte sans accès au Stock de biens n'en voit aucun).
  const [biens, setBiens] = useState({ charge: false, liste: [], erreur: null });
  useEffect(() => {
    let actif = true;
    listerBiensPourPlan(supabase).then((r) => {
      if (!actif) return;
      setBiens({ charge: true, liste: r.biens, erreur: r.erreur });
      if (bienDemande && !r.biens.some((b) => b.id === bienDemande)) { setDemandeIntrouvable(true); setValeur(""); }
    });
    return () => { actif = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const listes = useMemo(() => ({ biens: biens.liste, operations: operations || [] }), [biens.liste, operations]);
  const cible = lireRattachement(valeur);
  const bien = cible?.type === "bien" ? biens.liste.find((b) => String(b.id) === cible.id) || null : null;
  const operation = cible?.type === "operation" ? (operations || []).find((o) => String(o.id) === cible.id) || null : null;
  const libelleCible = libelleRattachement(cible, listes);

  // Études de la cible + celles qui la suivent (bien ↔ opération issue du bien).
  const charger = useCallback(async () => {
    if (!cible) { setEtudes({ charge: false, liste: [], erreur: null, notes: [] }); return; }
    setEtudes((e) => ({ ...e, charge: false }));
    const notes = [];
    let lien = {};
    if (cible.type === "operation") {
      const o = await bienDeOperation(supabase, cible.id);
      if (o.erreur) notes.push(`Lien avec le bien Invest illisible (${o.erreur}) : les études faites sur le bien avant l'achat ne sont pas affichées.`);
      else lien = { bienDeLOperation: o.bienId };
    } else {
      const o = await operationsDuBien(supabase, cible.id);
      if (o.erreur) notes.push(`Opérations issues de ce bien illisibles (${o.erreur}) : leurs études ne sont pas affichées.`);
      else lien = { operationsDuBien: o.operationIds };
    }
    const { bienIds, operationIds } = ciblesEtudes(cible, lien);
    const lectures = [
      ...bienIds.map((id) => listerEtudesBien(supabase, id, { avecArchivees }).then((r) => ({ ...r, propre: cible.type === "bien" && id === cible.id }))),
      ...operationIds.map((id) => listerEtudesOperation(supabase, id, { avecArchivees }).then((r) => ({ ...r, propre: cible.type === "operation" && id === cible.id }))),
    ];
    const res = await Promise.all(lectures);
    const propre = res.find((r) => r.propre);
    if (propre?.erreur) { setEtudes({ charge: true, liste: [], erreur: propre.erreur, notes: [] }); return; }
    for (const r of res) if (!r.propre && r.erreur) notes.push(`Études liées illisibles (${r.erreur}) : elles ne sont pas affichées.`);
    setEtudes({ charge: true, liste: fusionnerEtudes(...res.filter((r) => !r.erreur).map((r) => r.etudes)), erreur: null, notes });
  }, [valeur, avecArchivees]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { charger(); }, [charger]);

  const choisir = (v) => { setValeur(v); setDemandeIntrouvable(false); setForm(null); setEtudeOuverte(null); setEnvoi({ enCours: false, erreur: null }); };
  const nouvelleEtude = () => {
    setForm(bien ? { nom: nomEtudeBien(bien), adresse: adresseBien(bien), notes: "" }
      : operation ? { nom: "", adresse: operation.adresse || "", notes: "" } : FORM_VIDE);
    setEnvoi({ enCours: false, erreur: null });
  };

  const enregistrer = async () => {
    if (!String(form?.nom || "").trim()) { setEnvoi({ enCours: false, erreur: "Le nom de l'étude est obligatoire." }); return; }
    setEnvoi({ enCours: true, erreur: null });
    const vide = (t) => (String(t || "").trim() ? String(t).trim() : null);
    const champs = { nom: form.nom, adresse: vide(form.adresse), notes: vide(form.notes) };
    const r = cible?.type === "bien"
      ? await creerEtudeBien(supabase, { bienId: cible.id, ...champs })
      : await creerEtudeOperation(supabase, { operationId: cible?.id, ...champs });
    if (r.erreur) { setEnvoi({ enCours: false, erreur: `Création impossible : ${r.erreur}` }); return; }
    setEnvoi({ enCours: false, erreur: null });
    setForm(null);
    await charger();
    setEtudeOuverte(r.etude);
  };
  // « Études récentes » : ouvre l'étude directement, sur son bien ou son opération.
  const ouvrirEtude = (e) => { const r = rattachementDeLEtude(e); choisir(r ? valeurRattachement(r.type, r.id) : ""); setEtudeOuverte(e); };

  if (etudeOuverte) {
    return (
      <div style={s.page}>
        <EcranEtude T={T} acc={acc} role={role} etudeInitiale={etudeOuverte}
          rattachement={libelleRattachement(rattachementDeLEtude(etudeOuverte), listes)} retour={libelleCible}
          onRetour={() => { setEtudeOuverte(null); charger(); donneesRecherche.recharger(); }}/>
      </div>
    );
  }

  const avertissements = biens.charge && (
    <div style={{ fontSize: 13, color: T.textSub, marginTop: 8, display: "flex", flexDirection: "column", gap: 2 }}>
      {biens.erreur ? <span style={s.erreur}>{GROUPE_BIENS} illisibles ({biens.erreur}) : ils ne sont pas proposés.</span>
        : !listes.biens.length ? <span data-plan-v2-aucun-bien="">{GROUPE_BIENS} : aucun bien visible (il faut l'accès au Stock de biens de Profero Invest, ou aucun bien n'est en cours).</span> : null}
      {!listes.operations.length && <span>{GROUPE_OPERATIONS} : aucune opération reçue (liste vide ou illisible).</span>}
      {demandeIntrouvable && <span style={s.erreur}>Le bien demandé n'est pas dans la liste (archivé ou non visible pour vous).</span>}
    </div>
  );
  return (
    <div style={s.page}>
      <div style={{ marginBottom: 16 }}>
        <MobileHero accent={acc.accent}
          eyebrow={<span style={{ textTransform: "none" }}>Division de bâtiments · étude de préfaisabilité</span>}
          title="Profero Plan">
          <div data-profero-plan-bandeau style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5, color: HERO.sous }}>
            Étudier la division d'un bâtiment existant en logements. Chaque étude est rattachée à un bien Invest (avant l'achat) ou à une opération Réno.
            Elle ne remplace pas un plan d'exécution. Tout est en ligne : import du relevé iMapper, bâtiments et niveaux,
            contraintes, relevé technique, découpes (regroupement ou redécoupage), usages des pièces, assistant IA et exports.
          </div>
        </MobileHero>
      </div>

      {!biens.charge ? <div style={{ ...s.card, ...s.vide }}>Chargement des biens et des opérations…</div> : !cible ? (
        <EcranRecherche T={T} s={s} listes={listes} donnees={donneesRecherche} filtres={filtres} setFiltres={setFiltres}
          onChoisir={choisir} onOuvrirEtude={ouvrirEtude} avertissements={avertissements}/>
      ) : (
        <div style={{ ...s.card, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }} data-plan-v2-rattachement-choisi="">
          <button type="button" onClick={() => choisir("")} style={s.bouton()} data-plan-v2-changer-rattachement=""><Icon as={ArrowLeft} size={14}/> Changer</button>
          <span style={{ fontSize: 14 }}><span style={{ ...s.label, display: "inline", marginRight: 8 }}>Bien ou opération</span><b>{libelleCible}</b></span>
        </div>
      )}

      {cible && (
        <div style={s.card}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <div style={s.titre}>Études — {libelleCible}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <label style={{ fontSize: 13, color: T.textSub, display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={avecArchivees} onChange={(e) => setAvecArchivees(e.target.checked)}/> Afficher les études archivées
              </label>
              {!form && etudes.charge && !etudes.erreur && (
                <button onClick={nouvelleEtude} style={s.boutonPrincipal()}>
                  <Icon as={Plus} size={14}/> Nouvelle étude
                </button>
              )}
            </div>
          </div>

          {form && (
            <div style={{ padding: "12px 16px", borderRadius: 14, border: `1px solid ${acc.border}`, background: acc.bg10, marginBottom: 12 }}>
              <div style={s.grille}>
                <div><label style={s.label}>Nom de l'étude *</label>
                  <input value={form.nom} disabled={envoi.enCours} style={s.input} placeholder="ex. Division en 4 logements"
                    onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, nom: v })); }}/></div>
                <div><label style={s.label}>Adresse (facultatif)</label>
                  <input value={form.adresse} disabled={envoi.enCours} style={s.input}
                    onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, adresse: v })); }}/></div>
              </div>
              <div style={{ marginTop: 8 }}><label style={s.label}>Notes (facultatif)</label>
                <textarea value={form.notes} disabled={envoi.enCours} rows={2} style={{ ...s.input, resize: "vertical" }}
                  onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, notes: v })); }}/></div>
              {envoi.erreur && <div style={{ ...s.erreur, marginTop: 8 }}>{envoi.erreur}</div>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                <button onClick={() => setForm(null)} disabled={envoi.enCours} style={s.bouton(!envoi.enCours)}>Annuler</button>
                <button onClick={enregistrer} disabled={envoi.enCours} style={s.boutonPrincipal(!envoi.enCours)}>{envoi.enCours ? "Création…" : "Créer l'étude"}</button>
              </div>
            </div>
          )}

          {etudes.charge && etudes.notes.length > 0 && (
            <div style={{ ...s.erreur, marginBottom: 8 }} data-plan-v2-etudes-liees-illisibles="">{etudes.notes.map((n, i) => <div key={i}>{n}</div>)}</div>
          )}
          {!etudes.charge ? (
            <div style={s.vide}>Chargement…</div>
          ) : etudes.erreur ? (
            <div style={s.erreur}>Études illisibles ({etudes.erreur}) : la liste ne peut pas être affichée.
              <button onClick={charger} style={{ ...s.bouton(), marginLeft: 8 }}>Réessayer</button></div>
          ) : etudes.liste.length === 0 ? (
            <div style={s.vide}>{avecArchivees ? "Aucune étude pour ce bien ou cette opération." : "Aucune étude en cours pour ce bien ou cette opération."}</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {etudes.liste.map((e) => (
                <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", border: `1px ${e.archivee_le ? "dashed" : "solid"} ${T.border}`, borderRadius: 12 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{e.nom}
                      {e.archivee_le && <span style={{ marginLeft: 8, fontSize: 12, color: T.textSub }}><Icon as={Archive} size={11}/> archivée le {dateFr(e.archivee_le)}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: T.textSub }}>
                      Créée le {dateFr(e.created_at)}{e.adresse ? ` · ${e.adresse}` : ""}
                      {!memeRattachement(rattachementDeLEtude(e), cible) ? ` · ${libelleRattachement(rattachementDeLEtude(e), listes)}` : ""}
                    </div>
                  </div>
                  <button onClick={() => setEtudeOuverte(e)} style={s.bouton()}><Icon as={FolderOpen} size={14}/> Ouvrir</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
