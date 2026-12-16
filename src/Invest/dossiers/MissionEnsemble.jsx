// src/Invest/dossiers/MissionEnsemble.jsx — « Vue d'ensemble » d'une mission Offre 2, pensée pour le conseiller.
// De haut en bas : À FAIRE MAINTENANT · POINTS D'ATTENTION · EN BREF (projet et bien) · ACTIVITÉ RÉCENTE.
// Projet simplification-crm, tâche 7 : l'avancement ne s'affiche plus qu'une fois, dans le chemin d'étapes en tête de
// mission (la grille « Avancement » qui le doublait est retirée : son résumé est dans l'étape dépliée, InfosJalon).
// « État du dossier » et anomalies sont regroupés en un seul bloc « Points d'attention ». Plus aucun bouton de cette vue
// ne change d'onglet ni n'ouvre de panneau latéral : il OUVRE L'ÉTAPE SUR PLACE sous le chemin (dépliée + défilement),
// sauf Patrimoine / Documents, qui appartiennent au client et mènent à sa fiche (fil d'Ariane, onClientOnglet).
// `InfosJalon` = les informations clés d'un jalon, affichées dans l'étape dépliée (aucun recalcul).
import React, { useState } from "react";
import { LigneAction } from "../crm/FicheEnsemble";
import { Bloc, Pastille, Donnee, GrilleDonnees, EtatVide, COULEURS, eur, dateFr } from "./MissionUi";
import { MODES_TRAVAUX, resumeJalons, DETAIL_JALON, JALON_DE_CIBLE } from "./offre2Vue";

const ORANGE = "#d97706";

/** Données du projet (étape dépliée Projet et résumé « En bref » de la Vue d'ensemble : une seule source). */
function donneesProjet(m) {
  const capacite = m.capaciteEvaluee && m.analyse.capacite.calculable ? m.analyse.capacite.capaciteAchat : null;
  const obj = Object.fromEntries(m.criteres.objectifs.map((o) => [o.cle, o.valeur]));
  const strategie = m.strategie?.message_cle || m.strategie?.recommandation || null;
  return [
    { cle: "objectif", libelle: "Objectif", valeur: obj.objectif }, { cle: "budget", libelle: "Budget", valeur: obj.budget, type: "eur", source: m.criteres.objectifs.find((o) => o.cle === "budget")?.source }, { cle: "apport", libelle: "Apport", valeur: obj.apport, type: "eur" },
    { cle: "capacite", libelle: "Capacité d'investissement", valeur: capacite, type: "eur" }, { cle: "zone", libelle: "Zone", valeur: obj.zones }, { cle: "typo", libelle: "Typologie", valeur: obj.typologies },
    { cle: "strategie", libelle: "Stratégie retenue", valeur: strategie },
  ];
}

/** Compteurs de la recherche (étudiés, écartés, à analyser, visités, retenus). */
function ChiffresRecherche({ T, s }) {
  return (
    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12.5, color: T.textSub }}>
      <span><b style={{ color: T.text, fontSize: 15 }}>{s.etudies}</b> étudié{s.etudies > 1 ? "s" : ""}</span>
      <span><b style={{ color: T.text, fontSize: 15 }}>{s.ecartes}</b> écarté{s.ecartes > 1 ? "s" : ""}</span>
      <span><b style={{ color: T.text, fontSize: 15 }}>{s.aAnalyser}</b> à analyser</span>
      <span><b style={{ color: T.text, fontSize: 15 }}>{s.visites}</b> visité{s.visites > 1 ? "s" : ""}</span>
      <span><b style={{ color: T.text, fontSize: 15 }}>{s.retenus}</b> retenu{s.retenus > 1 ? "s" : ""}</span>
    </div>
  );
}

/** Bien retenu : adresse et prix (« Prix à compléter » si absent, jamais 0). */
function BienRetenu({ T, b, action }) {
  if (!b) return <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 3 }}>Aucun bien retenu pour le moment.</div>;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", marginTop: 3 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: T.text }}>{b.adresse || "Adresse non renseignée"}</div>
        <div style={{ fontSize: 12.5, color: b.prix === null ? ORANGE : T.textSub }}>{b.prix === null ? "Prix à compléter" : eur(b.prix)}</div>
      </div>
      {action}
    </div>
  );
}

/**
 * Informations clés d'un jalon dans l'étape dépliée : une ligne de résumé (resumeJalons), puis l'essentiel du jalon
 * (tout ce qu'affichait la grille « Avancement » retirée en tâche 7 : libellé, état, résumé). Pour éditer en détail, le bloc complet reste dans son onglet (« Tout le détail »).
 */
export function InfosJalon({ T, cle, m }) {
  const resume = resumeJalons(m)[cle];
  const detail = DETAIL_JALON[cle];
  const s = m.synthR, o = m.offre, pa = m.progression, f = m.finance, tr = m.travaux, tx = m.transmission;
  let corps = null;
  if (detail?.infos === "projet") corps = <GrilleDonnees T={T} donnees={donneesProjet(m)} colonnes={130} />;
  else if (detail?.infos === "recherche") corps = s.etudies === 0 ? <EtatVide T={T} titre="Aucun bien étudié" texte="La recherche n'a pas encore commencé." /> : <ChiffresRecherche T={T} s={s} />;
  else if (detail?.infos === "bien") corps = <BienRetenu T={T} b={s.retenu?.bien} />;
  else if (detail?.infos === "offre") corps = !o ? <EtatVide T={T} titre="Pas d'offre possible" texte="Aucun bien retenu : l'offre se prépare sur le bien retenu." />
    : o.vide ? <EtatVide T={T} titre="Aucune offre" texte="Le bien retenu n'a pas encore d'offre d'achat." />
    : <GrilleDonnees T={T} colonnes={130} donnees={[
        { cle: "statut", libelle: "Statut", valeur: o.statut }, { cle: "affiche", libelle: "Prix affiché", valeur: o.prixAffiche, type: "eur" },
        { cle: "conseille", libelle: "Prix conseillé", valeur: o.prixConseille, type: "eur" }, { cle: "propose", libelle: "Prix proposé", valeur: o.prixPropose, type: "eur" },
        { cle: "date", libelle: "Date de l'offre", valeur: dateFr(o.dateOffre) }, { cle: "limite", libelle: "Date limite", valeur: dateFr(o.dateLimite) }]} />;
  else if (detail?.infos === "acquisition") corps = <GrilleDonnees T={T} colonnes={130} donnees={[
        { cle: "etape", libelle: "Où en est l'achat", valeur: pa.acte ? "Acte signé" : pa.courante || "Pas commencé" },
        { cle: "conditions", libelle: "Conditions suspensives", valeur: pa.conditions ? `${pa.conditions} dont ${pa.conditionsOuvertes} à lever` : pa.aucuneCondition ? "Aucune saisie" : null }]} />;
  else if (detail?.infos === "financement") corps = <GrilleDonnees T={T} colonnes={130} donnees={[
        { cle: "statut", libelle: "Statut", valeur: f.demarre ? f.libelle : "À constituer" },
        { cle: "banques", libelle: "Banques consultées", valeur: f.demarre ? String(f.nbBanques) : null }]} />;
  else if (detail?.infos === "travaux") corps = <GrilleDonnees T={T} colonnes={130} donnees={[
        { cle: "mode", libelle: "Travaux", valeur: tr.mode ? MODES_TRAVAUX[tr.mode] : null }, { cle: "budget", libelle: "Budget travaux", valeur: tr.budget, type: "eur" },
        { cle: "debut", libelle: "Début", valeur: dateFr(tr.debut) }, { cle: "fin", libelle: "Fin", valeur: dateFr(tr.fin) }]} />;
  else if (detail?.infos === "transmission") corps = <GrilleDonnees T={T} colonnes={130} donnees={[
        { cle: "date", libelle: "Transmis le", valeur: dateFr(tx.date) }, { cle: "dest", libelle: "Destinataire", valeur: tx.destinataire || null },
        { cle: "docs", libelle: "Documents remis", valeur: tx.documents.length ? String(tx.documents.length) : null }]} />;
  return (
    <div data-infos-jalon={cle} style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: 0.8, textTransform: "uppercase", color: T.textMuted }}>L'essentiel · {detail?.texte}</div>
      <div style={{ fontSize: 13, fontWeight: 800, color: T.text }}>{resume}</div>
      {corps}
    </div>
  );
}

/** Anomalies déjà dites ailleurs dans la vue : « sans action » (alerte du bandeau), patrimoine et documents (tuiles). */
const DEJA_AFFICHEES = new Set(["sans_action", "patrimoine", "documents"]);

export default function MissionEnsemble({ T, fiche, m, ouvrirSurPlace, ouvrirEtapeSurPlace, ouvrirDefinir, onClientOnglet, recharger, modifiable }) {
  const [tout, setTout] = useState(false);
  const liste = tout ? m.actions.tout : m.actions.visibles;
  const s = m.synthR, b = s.retenu?.bien;
  // Étape bloquée nommée par son libellé (pilotage) : on ouvre celle-là ; à défaut, l'étape à renseigner.
  const etapeNommee = (libelle) => fiche.parcours.find((e) => e.present && e.libelle === libelle)?.cle ?? m.etapeDefinir;
  // Un seul geste : la cible d'un point d'attention ouvre l'étape sur place, ou la fiche du client pour ce qui est à lui.
  const agir = (cible, code = "") => {
    const c = String(cible || "");
    if (c.startsWith("client:")) onClientOnglet?.(c.slice(7));
    else if (c === "definir") ouvrirDefinir();
    else if (c === "etape") ouvrirEtapeSurPlace(code.startsWith("bloque-") ? etapeNommee(code.slice(7)) : m.etapeDefinir);
    else ouvrirSurPlace(JALON_DE_CIBLE[c] ?? null);
  };
  const anomalies = m.anomalies.filter((x) => !DEJA_AFFICHEES.has(x.code));
  const projet = Object.fromEntries(donneesProjet(m).map((x) => [x.cle, x]));
  const resume = resumeJalons(m);
  const tuiles = [
    { k: "pat", l: "Patrimoine client", v: m.patrimoine.vide ? "À compléter" : `${m.patrimoine.pourcentage} %`, c: m.patrimoine.vide || m.patrimoine.pourcentage < 100 ? ORANGE : COULEURS.termine, b: "Voir le patrimoine", f: () => agir("client:patrimoine"), titre: "Ouvre la fiche du client, bloc Patrimoine" },
    { k: "doc", l: "Documents", v: `${m.docs.recus} / ${m.docs.total}`, c: m.docs.recus < m.docs.total ? ORANGE : COULEURS.termine, b: "Voir les documents", f: () => agir("client:documents"), titre: "Ouvre la fiche du client, bloc Documents" },
    { k: "fin", l: "Financement", v: m.finance.demarre ? m.finance.libelle : "À constituer", c: m.finance.acceptee ? COULEURS.termine : m.finance.refus ? COULEURS.bloque : T.text, b: "Ouvrir l'étape", f: () => agir("financement"), titre: "Déplie l'étape Financement sous le chemin" },
    { k: "acq", l: "Acquisition", v: m.progression.acte ? "Acte signé" : (m.progression.courante || "Pas commencée"), c: m.progression.acte ? COULEURS.termine : T.text, b: "Ouvrir l'étape", f: () => agir("acquisition"), titre: "Déplie l'étape Acquisition sous le chemin" },
  ];
  const lien = (libelle, jalon) => <button className="inv-btn inv-btn-sm" style={{ fontSize: 11 }} title="Déplie l'étape sous le chemin" onClick={() => ouvrirSurPlace(jalon)}>{libelle}</button>;
  return (
    <>
      <Bloc T={T} titre={`À faire maintenant${m.actions.total ? ` · ${m.actions.total}` : ""}`}
        action={m.actions.total > m.actions.visibles.length && <button className="inv-btn inv-btn-sm" onClick={() => setTout((v) => !v)}>{tout ? "Réduire" : "Voir toutes les actions"}</button>}>
        {liste.length === 0
          ? <EtatVide T={T} titre="Rien à faire pour le moment" texte="Aucune action ouverte sur cette mission." action={modifiable && <button className="inv-btn inv-btn-sm" onClick={ouvrirDefinir}>Définir la prochaine action</button>} />
          : <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {liste.map((a) => <LigneAction key={a.id} T={T} a={a} onChange={recharger} onDefinir={ouvrirDefinir}
                onOuvrirEtape={() => ouvrirEtapeSurPlace(a.source === "blocage" ? etapeNommee(a.mission) : m.etapeDefinir)} />)}
            </ol>}
      </Bloc>

      <Bloc T={T} titre={`Points d'attention${anomalies.length ? ` · ${anomalies.length}` : ""}`}>
        <div data-points-attention="oui" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 6 }}>
          {tuiles.map((t) => (
            <div key={t.k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, padding: "5px 9px", borderRadius: 9, border: `1px solid ${T.border}`, minWidth: 0 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: T.textMuted }}>{t.l}</div>
                <div style={{ fontSize: 13.5, fontWeight: 900, color: t.c, overflowWrap: "anywhere" }}>{t.v}</div>
              </div>
              <button className="inv-btn inv-btn-sm" style={{ fontSize: 11, whiteSpace: "nowrap" }} title={t.titre} onClick={t.f}>{t.b}</button>
            </div>
          ))}
        </div>
        {anomalies.length > 0 && (
          <ul style={{ margin: "8px 0 0", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 3 }}>
            {anomalies.map((x) => (
              <li key={x.code} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12.5, color: x.niveau === "danger" ? COULEURS.bloque : "#b45309", fontWeight: 700 }}>
                <span>⚠ {x.libelle}</span>
                <button className="inv-btn inv-btn-sm" style={{ fontSize: 11 }} title={String(x.cible).startsWith("client:") ? "Ouvre la fiche du client" : "Déplie l'étape sous le chemin"} onClick={() => agir(x.cible, x.code)}>Voir</button>
              </li>
            ))}
          </ul>
        )}
      </Bloc>

      <Bloc T={T} titre="En bref" action={<div style={{ display: "flex", gap: 4 }}>{lien("Projet", "projet")}{lien("Recherche", "recherche")}{lien("Bien", "bien")}</div>}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: "8px 14px" }}>
          {[projet.objectif, projet.budget, projet.zone].map((d) => <Donnee key={d.cle} T={T} {...d} />)}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 10.5, color: T.textMuted, fontWeight: 700 }}>Bien retenu</div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: b ? T.text : T.textMuted, overflowWrap: "anywhere" }}>{resume.bien}</div>
            {b && <div style={{ fontSize: 12, color: b.prix === null ? ORANGE : T.textSub }}>{b.prix === null ? "Prix à compléter" : eur(b.prix)}</div>}
          </div>
        </div>
      </Bloc>

      <Bloc T={T} titre="Activité récente">
        {m.activite.length === 0 ? <EtatVide T={T} titre="Aucune activité enregistrée" /> : (
          <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 5 }}>
            {m.activite.map((a) => (
              <li key={a.id} style={{ display: "grid", gridTemplateColumns: "82px 80px minmax(0,1fr)", gap: 8, fontSize: 12.5, alignItems: "baseline" }}>
                <span style={{ color: T.textMuted, fontSize: 11.5 }}>{dateFr(a.quand) || "—"}</span>
                <Pastille couleur={COULEURS.cours}>{a.genre}</Pastille>
                <span style={{ color: T.text, overflowWrap: "anywhere" }}>{a.texte || "—"}{a.auteur && <span style={{ color: T.textMuted }}> · {a.auteur}</span>}</span>
              </li>
            ))}
          </ol>
        )}
      </Bloc>
    </>
  );
}
