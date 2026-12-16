// src/SousTraitant/EspaceSousTraitantEcran.jsx — espace sous-traitant : AFFICHAGE.
// (projet « Chantiers sous-traités », tâche 12)
//
// Composants sans aucun appel à la base : les données arrivent déjà mises en
// forme par le module pur espaceSousTraitantVue.mjs (listes blanches, aucun
// prix), les gestes remontent par `actions`. Pensé pour le téléphone : une
// colonne, boutons larges, textes lisibles sans zoom.
import React, { useEffect, useState } from "react";
import { CHARTE_NUIT as C } from "../Portail/portailCharte.mjs";
import { normaliserPourcentage } from "./espaceSousTraitantVue.mjs";

export const CSS_ESPACE_SOUS_TRAITANT = `
@import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap');
.st-racine{min-height:100vh;background:linear-gradient(180deg,${C.fondHaut} 0%,${C.fond} 240px);color:${C.texte};font-family:Inter,system-ui,sans-serif;font-size:16px;-webkit-text-size-adjust:100%}
.st-entete{display:flex;align-items:center;gap:12px;padding:calc(14px + env(safe-area-inset-top)) 16px 14px;color:${C.surFond}}
.st-entete-titre{flex:1;min-width:0}
.st-surtitre{margin:0;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:${C.or}}
.st-titre{margin:2px 0 0;font-family:'Barlow Condensed',sans-serif;font-size:26px;font-weight:800;line-height:1.1;overflow-wrap:anywhere}
.st-main{max-width:640px;margin:0 auto;padding:0 12px calc(32px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:14px}
.st-carte{background:${C.carte};border-radius:16px;padding:16px;box-shadow:0 8px 24px rgba(0,0,0,.18)}
.st-h2{margin:0 0 10px;font-family:'Barlow Condensed',sans-serif;font-size:21px;font-weight:800;color:${C.marine}}
.st-h3{margin:18px 4px 8px;font-family:'Barlow Condensed',sans-serif;font-size:18px;font-weight:700;color:${C.surFondDoux};letter-spacing:1px;text-transform:uppercase}
.st-meta{color:${C.doux};font-size:15px;line-height:1.45;margin:2px 0}
.st-texte{font-size:16px;line-height:1.5;margin:0;white-space:pre-wrap;overflow-wrap:anywhere}
.st-btn{min-height:48px;padding:10px 18px;border-radius:12px;border:none;font:inherit;font-weight:700;font-size:16px;cursor:pointer}
.st-btn-or{background:${C.or};color:${C.marine}}
.st-btn-clair{background:rgba(255,255,255,.14);color:${C.surFond}}
.st-btn-ligne{background:transparent;color:${C.bleu700};border:1px solid ${C.bord}}
.st-btn:disabled{opacity:.6;cursor:default}
.st-chantier{display:block;width:100%;text-align:left;border:none;font:inherit;color:inherit;cursor:pointer;min-height:44px}
.st-pastille{display:inline-block;padding:3px 10px;border-radius:999px;font-size:13px;font-weight:700;margin-right:6px}
.st-info{padding:12px 14px;border-radius:12px;background:${C.creme};color:${C.texte};font-size:15px;line-height:1.45}
.st-erreur{padding:12px 14px;border-radius:12px;background:#fdecec;color:${C.rouge};font-size:15px;line-height:1.45;font-weight:600}
.st-ok{padding:10px 12px;border-radius:12px;background:#e8f5ec;color:${C.vert};font-size:15px;font-weight:600}
.st-ouvrage{border-top:1px solid ${C.bord};padding:14px 0}
.st-ouvrage:first-of-type{border-top:none}
.st-ligne{display:flex;align-items:center;gap:10px}
.st-curseur{flex:1;min-width:0;height:44px;accent-color:${C.or}}
.st-pct{width:76px;min-height:44px;font:inherit;font-size:16px;text-align:center;border:1px solid ${C.bord};border-radius:10px}
.st-plan{display:flex;justify-content:space-between;align-items:center;gap:10px;width:100%;min-height:48px;padding:10px 12px;margin-top:8px;border:1px solid ${C.bord};border-radius:12px;background:#fff;font:inherit;font-size:16px;cursor:pointer;text-align:left}
.st-input{width:100%;box-sizing:border-box;min-height:48px;padding:10px 12px;font:inherit;font-size:16px;border:1px solid ${C.bord};border-radius:12px}
.st-libelle{display:block;font-weight:600;font-size:15px;margin:0 0 6px}
`;

export function Cadre({ children, titre = "Espace sous-traitant", surtitre = "Profero Rénovation", gauche = null, droite = null }) {
  useEffect(() => {
    // Vue « téléphone » : pas de zoom automatique sur les champs.
    if (!document.querySelector('meta[name="viewport"]')) {
      const m = document.createElement("meta"); m.name = "viewport"; m.content = "width=device-width, initial-scale=1"; document.head.appendChild(m);
    }
  }, []);
  return (
    <div className="st-racine">
      <style>{CSS_ESPACE_SOUS_TRAITANT}</style>
      <header className="st-entete">
        {gauche}
        <div className="st-entete-titre">
          <p className="st-surtitre">{surtitre}</p>
          <h1 className="st-titre">{titre}</h1>
        </div>
        {droite}
      </header>
      <main className="st-main">{children}</main>
    </div>
  );
}

export const Info = ({ children }) => <div className="st-info" role="status">{children}</div>;
export const Erreur = ({ children }) => <div className="st-erreur" role="alert">{children}</div>;

function Pastille({ archive, statut }) {
  return (
    <>
      {archive && <span className="st-pastille" style={{ background: "#e5e7eb", color: C.doux }}>Archivé</span>}
      {statut && <span className="st-pastille" style={{ background: C.creme, color: C.marine }}>{statut}</span>}
    </>
  );
}

function CarteChantier({ c, onOuvrir }) {
  return (
    <div className="st-carte" style={c.archive ? { opacity: 0.85 } : null}>
      <button type="button" className="st-chantier" onClick={() => onOuvrir(c.id)} aria-label={`Ouvrir le chantier ${c.nom}`}>
        <div style={{ marginBottom: 6 }}><Pastille archive={c.archive} statut={c.statut} /></div>
        <div className="st-h2" style={{ margin: "0 0 4px" }}>{c.nom}</div>
        {c.operation && c.operation !== c.nom && <p className="st-meta">{c.operation}</p>}
        <p className="st-meta">{c.adresse || "Adresse pas encore communiquée"}</p>
        <p className="st-meta">{c.periode}</p>
        <p className="st-meta" style={{ color: C.bleu700, fontWeight: 700, marginTop: 8 }}>Voir le chantier ›</p>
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
        Avancement enregistré : {o.aConfirmer ? <strong style={{ color: C.ambre }}>à confirmer</strong> : <strong style={{ color: C.marine }}>{o.avancement} %</strong>}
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
      <div className="st-carte">
        <div style={{ marginBottom: 6 }}><Pastille archive={f.archive} statut={f.statut} /></div>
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
              <span style={{ color: C.bleu700, fontWeight: 700 }}>Ouvrir</span>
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
