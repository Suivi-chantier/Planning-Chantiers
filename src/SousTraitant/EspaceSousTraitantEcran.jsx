// src/SousTraitant/EspaceSousTraitantEcran.jsx — espace sous-traitant : AFFICHAGE.
// (projet « Chantiers sous-traités », tâche 12)
//
// Composants sans aucun appel à la base : les données arrivent déjà mises en
// forme par le module pur espaceSousTraitantVue.mjs (listes blanches, aucun
// prix), les gestes remontent par `actions`. Pensé pour le téléphone : une
// colonne, boutons larges, textes lisibles sans zoom. Le cadre (héro avec le
// logo du groupe Profero) est dans CadreSousTraitant.jsx.
import React, { useEffect, useState } from "react";
import { normaliserPourcentage } from "./espaceSousTraitantVue.mjs";

// Habillage (17/12/2026) : héro, cartes, pastilles et boutons de la Rénovation, définis
// dans CadreSousTraitant.jsx (feuille de style « st-* »). Ce fichier n'emploie que ces
// classes : aucune couleur en dur, aucun module du bureau.

/** Ton de la pastille d'un statut affiché (habillage seulement). */
const TON_STATUT = Object.freeze({ "En cours": "or", "Planifié": "bleu", "Terminé": "vert" });

export const Info = ({ children }) => <div className="st-info" role="status">{children}</div>;
export const Erreur = ({ children }) => <div className="st-erreur" role="alert">{children}</div>;

function Pastille({ archive, statut }) {
  if (!archive && !statut) return null;
  return (
    <div className="st-pastilles">
      {archive && <span className="st-pastille st-ton-neutre">Archivé</span>}
      {statut && <span className={`st-pastille st-ton-${TON_STATUT[statut] || "neutre"}`}>{statut}</span>}
    </div>
  );
}

function CarteChantier({ c, onOuvrir }) {
  return (
    <div className={`st-carte ${c.archive ? "st-carte-archive" : "st-carte-accent"}`}>
      <button type="button" className="st-chantier" onClick={() => onOuvrir(c.id)} aria-label={`Ouvrir le chantier ${c.nom}`}>
        <Pastille archive={c.archive} statut={c.statut} />
        <div className="st-h2" style={{ margin: "0 0 4px" }}>{c.nom}</div>
        {c.operation && c.operation !== c.nom && <p className="st-meta">{c.operation}</p>}
        <p className="st-meta">{c.adresse || "Adresse pas encore communiquée"}</p>
        <p className="st-meta">{c.periode}</p>
        <p className="st-meta st-lien" style={{ marginTop: 10 }}>Voir le chantier ›</p>
      </button>
    </div>
  );
}

/** Liste des chantiers : en cours d'abord, archivés à part et marqués. */
export function ListeChantiers({ liste, actions }) {
  if (!liste) return <div className="st-carte"><Info>Chargement de vos chantiers…</Info></div>;
  if (liste.etat === "erreur") {
    return (
      <div className="st-carte">
        <Erreur>Impossible de charger vos chantiers pour le moment. Vérifiez votre connexion et réessayez.</Erreur>
        <button type="button" className="st-btn st-btn-or" style={{ marginTop: 12, width: "100%" }} onClick={actions.recharger}>Réessayer</button>
      </div>
    );
  }
  if (liste.etat === "vide") return <div className="st-carte"><Info>Aucun chantier ne vous est confié pour le moment. Profero vous préviendra dès qu'un chantier vous sera attribué.</Info></div>;
  return (
    <>
      {liste.enCours.length ? liste.enCours.map((c) => <CarteChantier key={c.id} c={c} onOuvrir={actions.ouvrirChantier} />)
        : <div className="st-carte"><Info>Aucun chantier en cours. Vos chantiers terminés sont ci-dessous.</Info></div>}
      {liste.archives.length > 0 && (
        <>
          <h2 className="st-h3">Chantiers archivés</h2>
          {liste.archives.map((c) => <CarteChantier key={c.id} c={c} onOuvrir={actions.ouvrirChantier} />)}
        </>
      )}
    </>
  );
}

/** Un ouvrage : libellé, quantité, curseur + % et bouton d'enregistrement. */
function LigneOuvrage({ o, chantierId, saisieOuverte, actions }) {
  const [valeur, setValeur] = useState(o.avancement ?? 0);
  const [saisie, setSaisie] = useState(String(o.avancement ?? ""));
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);
  useEffect(() => { setValeur(o.avancement ?? 0); setSaisie(o.avancement == null ? "" : String(o.avancement)); }, [o.avancement]);

  const pct = normaliserPourcentage(saisie);
  const change = pct != null && pct !== o.avancement;
  const enregistrer = async () => {
    if (pct == null) { setRetour({ ok: false, message: "Saisissez un pourcentage entre 0 et 100." }); return; }
    setEnvoi(true); setRetour(null);
    const r = await actions.saisirAvancement(chantierId, o.id, pct);
    setEnvoi(false); setRetour(r);
  };

  return (
    <div className="st-ouvrage">
      <div style={{ fontWeight: 700, fontSize: 16, overflowWrap: "anywhere" }}>{o.libelle}</div>
      {o.quantite && <p className="st-meta">Quantité : {o.quantite}</p>}
      <p className="st-meta">
        Avancement enregistré : {o.aConfirmer ? <strong className="st-a-confirmer">à confirmer</strong> : <strong className="st-valeur">{o.avancement} %</strong>}
      </p>
      {o.aConfirmer && <p className="st-meta" style={{ fontSize: 14 }}>Profero n'a pas encore un avancement unique pour cet ouvrage. Indiquez où vous en êtes : votre saisie fera foi.</p>}
      {saisieOuverte && (
        <>
          <div className="st-ligne" style={{ marginTop: 8 }}>
            <input className="st-curseur" type="range" min={0} max={100} step={5} value={pct ?? valeur}
              aria-label={`Avancement de ${o.libelle}`}
              onChange={(e) => { setValeur(Number(e.target.value)); setSaisie(e.target.value); setRetour(null); }} />
            <input className="st-pct" inputMode="numeric" value={saisie} aria-label={`Avancement de ${o.libelle} en %`}
              onChange={(e) => { setSaisie(e.target.value); setRetour(null); }} />
            <span aria-hidden="true">%</span>
          </div>
          {(change || envoi) && (
            <button type="button" className="st-btn st-btn-or" style={{ width: "100%", marginTop: 8 }} disabled={envoi} onClick={enregistrer}>
              {envoi ? "Enregistrement…" : `Enregistrer ${pct ?? "?"} %`}
            </button>
          )}
        </>
      )}
      {retour && <div style={{ marginTop: 8 }}>{retour.ok ? <div className="st-ok" role="status">{retour.message}</div> : <Erreur>{retour.message}</Erreur>}</div>}
    </div>
  );
}

/** Fiche d'un chantier : adresse, dates, contrat, consignes, plans, ouvrages. */
export function FicheChantier({ fiche, actions }) {
  if (!fiche) return <div className="st-carte"><Info>Chargement du chantier…</Info></div>;
  if (fiche.etat === "erreur") {
    return (
      <div className="st-carte">
        <Erreur>Impossible de charger ce chantier pour le moment. Vérifiez votre connexion et réessayez.</Erreur>
        <button type="button" className="st-btn st-btn-or" style={{ marginTop: 12, width: "100%" }} onClick={actions.recharger}>Réessayer</button>
      </div>
    );
  }
  if (fiche.etat === "introuvable") return <div className="st-carte"><Info>Ce chantier ne vous est pas ou plus confié.</Info></div>;
  const f = fiche.fiche;
  return (
    <>
      <div className={`st-carte ${f.archive ? "st-carte-archive" : "st-carte-accent"}`}>
        <Pastille archive={f.archive} statut={f.statut} />
        {f.operation && f.operation !== f.nom && <p className="st-meta">{f.operation}</p>}
        <h2 className="st-h2" style={{ marginTop: 4 }}>Le chantier</h2>
        <p className="st-texte"><strong>Adresse : </strong>{f.adresse || "pas encore communiquée"}</p>
        <p className="st-texte" style={{ marginTop: 6 }}><strong>Intervention : </strong>{f.periode}</p>
        <p className="st-texte" style={{ marginTop: 6 }}><strong>Votre contrat : </strong>{f.montant.texte}</p>
        {f.archive && <div style={{ marginTop: 10 }}><Info>Ce chantier est archivé : vous pouvez le consulter, la saisie de l'avancement est fermée.</Info></div>}
      </div>

      <div className="st-carte">
        <h2 className="st-h2">Consignes de Profero</h2>
        {f.consignes.etat === "ok" ? <p className="st-texte">{f.consignes.texte}</p> : <Info>{f.consignes.texte}</Info>}
      </div>

      <div className="st-carte">
        <h2 className="st-h2">Plans</h2>
        {f.plans.length === 0 ? <Info>Aucun plan n'est rattaché à ce chantier pour le moment.</Info>
          : f.plans.map((p) => (
            <button key={p.id} type="button" className="st-plan" onClick={() => actions.ouvrirPlan(p)}>
              <span style={{ overflowWrap: "anywhere" }}>{p.nom}{p.maj && <span className="st-meta" style={{ display: "block", fontSize: 13 }}>Mis à jour le {p.maj}</span>}</span>
              <span className="st-lien">Ouvrir</span>
            </button>
          ))}
      </div>

      <div className="st-carte">
        <h2 className="st-h2">Avancement des ouvrages</h2>
        {f.ouvrages.message ? <Info>{f.ouvrages.message}</Info>
          : f.ouvrages.liste.length === 0 ? <Info>Aucun ouvrage n'est détaillé pour ce chantier.</Info>
          : (
            <>
              {f.saisieOuverte && <p className="st-meta" style={{ marginBottom: 6 }}>Faites glisser le curseur ou tapez le pourcentage, puis enregistrez. Profero voit votre saisie tout de suite.</p>}
              {f.ouvrages.liste.map((o) => <LigneOuvrage key={o.id} o={o} chantierId={f.id} saisieOuverte={f.saisieOuverte} actions={actions} />)}
            </>
          )}
      </div>
    </>
  );
}
