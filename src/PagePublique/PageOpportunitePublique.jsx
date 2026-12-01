// src/PagePublique/PageOpportunitePublique.jsx — page publique d'une opportunité
// Profero Invest (`/o/:jeton`, tâche 17). Sans connexion, mobile d'abord.
//
// Elle ne lit QUE la route serveur `/api/opportunite-publique` : aucun accès à la
// base, aucun module du bureau (le visiteur ne reçoit pas le code de l'application
// collaborateurs). Ce qui s'affiche est exactement la réponse de la liste blanche
// côté serveur : ville et secteur (jamais d'adresse), chiffres clés avec leur
// nature, points forts, photos, mention prévisionnelle (toujours affichée).
// Boutons « Recevoir le dossier complet » et « Prendre rendez-vous » : e-mail ou
// téléphone des coordonnées commerciales (le formulaire arrive en tâche 18).
import React, { useEffect, useState } from "react";

const LOGO = "/logos/profero-invest-h.png";
const C = { marine: "#071426", bleu: "#133477", or: "#d6a84c", orFonce: "#b8872c", creme: "#f7f1e5", encre: "#111827", doux: "#667085", bord: "rgba(15,23,42,.12)" };

const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap');
  html,body{margin:0;background:${C.creme}}
  .pp *{box-sizing:border-box}
  .pp{min-height:100vh;color:${C.encre};font-family:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;-webkit-text-size-adjust:100%;padding-bottom:84px}
  .pp-titre,.pp h1,.pp h2,.pp-chiffre{font-family:'Barlow Condensed','Barlow',Arial,sans-serif}
  .pp-bandeau{background:#fff;border-bottom:3px solid ${C.or};padding:10px 16px}
  .pp-bandeau img{height:34px;width:auto;display:block;max-width:100%}
  .pp-hero{background:${C.marine};color:#fff}
  .pp-photo{width:100%;aspect-ratio:4/3;max-height:420px;object-fit:cover;display:block;background:#0b1f3a}
  .pp-hero-txt{padding:18px 16px 22px;max-width:760px;margin:0 auto}
  .pp-lieu{display:inline-block;background:${C.or};color:${C.marine};font-weight:700;font-size:13px;border-radius:999px;padding:3px 12px}
  .pp-strat{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#c9d2e2;margin-left:8px}
  .pp h1{margin:12px 0 8px;font-size:38px;line-height:1.02;font-weight:700}
  .pp-acc{margin:0;font-size:16px;line-height:1.4;color:#e5eaf3}
  .pp-main{max-width:760px;margin:0 auto;padding:16px;display:flex;flex-direction:column;gap:14px}
  .pp-carte{background:#fff;border:1px solid ${C.bord};border-radius:16px;padding:16px}
  .pp h2{margin:0 0 10px;font-size:20px;letter-spacing:.02em;color:${C.marine}}
  .pp-grille{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .pp-kpi{background:${C.marine};color:#fff;border-radius:12px;padding:12px}
  .pp-chiffre{display:block;font-size:30px;line-height:1;font-weight:700;color:${C.or};white-space:nowrap}
  .pp-kpi i{display:block;font-style:normal;font-size:13px;margin-top:6px;color:#d3dbe9;line-height:1.25}
  .pp-nature{display:block;font-size:11px;color:#8e9bb3;margin-top:2px}
  .pp-nature-c{font-size:11px;color:${C.doux};margin-left:6px}
  .pp ul{margin:0;padding-left:20px;line-height:1.5}
  .pp li{margin:3px 0}
  .pp-ligne{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid ${C.bord};font-size:15px}
  .pp-ligne:first-of-type{border-top:0}
  .pp-ligne b{white-space:nowrap}
  .pp-galerie{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .pp-galerie img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;display:block}
  .pp-mention{font-size:12.5px;line-height:1.45;color:${C.doux}}
  .pp-barre{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:3px solid ${C.or};padding:10px 12px;display:flex;gap:10px;justify-content:center;z-index:5}
  .pp-btn{flex:1;max-width:340px;text-align:center;text-decoration:none;font:700 15px 'Inter',system-ui,sans-serif;border-radius:12px;padding:13px 10px;min-height:46px;border:1px solid ${C.marine}}
  .pp-btn-or{background:linear-gradient(135deg,#fff0c8,${C.or});color:${C.marine};border-color:${C.or}}
  .pp-btn-out{background:#fff;color:${C.marine}}
  .pp-etat{max-width:520px;margin:0 auto;padding:64px 20px;text-align:center}
  .pp-etat h1{color:${C.marine};font-size:30px;margin:0 0 10px}
  @media (min-width:700px){.pp h1{font-size:52px}.pp-grille{grid-template-columns:repeat(3,1fr)}.pp-galerie{grid-template-columns:repeat(3,1fr)}}
`;

const jetonDeLUrl = () => (window.location.pathname.match(/^\/o\/([^/]+)\/?$/) || [])[1] || "";
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
const chiffresTel = (t) => String(t || "").replace(/[^\d+]/g, "");

export function lienDossier(rep) {
  const email = rep?.coordonnees?.email;
  if (!email) return null;
  const objet = `Dossier complet — ${[rep.titre, rep.ville].filter(Boolean).join(" — ")}`;
  return `mailto:${email}?subject=${encodeURIComponent(objet)}`;
}
export function lienRendezVous(rep) {
  const tel = chiffresTel(rep?.coordonnees?.telephone);
  if (tel) return `tel:${tel}`;
  const email = rep?.coordonnees?.email;
  if (!email) return null;
  return `mailto:${email}?subject=${encodeURIComponent(`Demande de rendez-vous — ${[rep.titre, rep.ville].filter(Boolean).join(" — ")}`)}`;
}

function Etat({ titre, texte }) {
  return (
    <div className="pp"><style>{CSS}</style>
      <div className="pp-bandeau"><img src={LOGO} alt="Profero Invest" /></div>
      <div className="pp-etat"><h1>{titre}</h1><p style={{ color: C.doux, lineHeight: 1.5 }}>{texte}</p></div>
    </div>
  );
}

export default function PageOpportunitePublique() {
  const [etat, setEtat] = useState({ statut: "chargement", rep: null });

  useEffect(() => {
    const jeton = jetonDeLUrl();
    let annule = false;
    // Page non indexable, même si l'en-tête serveur manquait.
    const meta = document.createElement("meta"); meta.name = "robots"; meta.content = "noindex, nofollow"; document.head.appendChild(meta);
    (async () => {
      try {
        const r = await fetch(`/api/opportunite-publique?jeton=${encodeURIComponent(jeton)}`, { headers: { Accept: "application/json" } });
        if (annule) return;
        if (r.status === 404) return setEtat({ statut: "introuvable", rep: null });
        if (r.status === 429) return setEtat({ statut: "limite", rep: null });
        if (!r.ok) return setEtat({ statut: "erreur", rep: null });
        const rep = await r.json();
        document.title = [rep.titre || "Opportunité", rep.ville].filter(Boolean).join(" — ") + " · Profero Invest";
        setEtat({ statut: "ok", rep });
      } catch { if (!annule) setEtat({ statut: "erreur", rep: null }); }
    })();
    return () => { annule = true; meta.remove(); };
  }, []);

  if (etat.statut === "chargement") return <Etat titre="Chargement…" texte="" />;
  if (etat.statut === "introuvable") return <Etat titre="Cette page n'est pas disponible" texte="Le lien est peut-être périmé. Contactez votre interlocuteur Profero Invest pour recevoir le lien à jour." />;
  if (etat.statut === "limite") return <Etat titre="Un instant" texte="Trop de consultations en peu de temps. Réessayez dans une minute." />;
  if (etat.statut === "erreur") return <Etat titre="Page momentanément indisponible" texte="Impossible de charger la page pour l'instant. Réessayez dans quelques minutes." />;

  const rep = etat.rep;
  const principale = (rep.photos || []).find((p) => p.principale) || rep.photos?.[0];
  const autres = (rep.photos || []).filter((p) => p !== principale);
  const lieu = [rep.ville, rep.secteur].filter(Boolean).join(" · ");
  const dossier = lienDossier(rep), rdv = lienRendezVous(rep);
  const Nature = ({ n }) => (n ? <span className="pp-nature-c">({n})</span> : null);

  return (
    <div className="pp" data-page="opportunite-publique">
      <style>{CSS}</style>
      <div className="pp-bandeau"><img src={LOGO} alt="Profero Invest" /></div>
      <div className="pp-hero">
        {principale && <img className="pp-photo" src={principale.url} alt={rep.titre || "Photo du bien"} />}
        <div className="pp-hero-txt">
          {lieu && <span className="pp-lieu">{lieu}</span>}
          {rep.strategie && <span className="pp-strat">{rep.strategie}</span>}
          <h1>{rep.titre || "Opportunité d'investissement"}</h1>
          {rep.accroche && <p className="pp-acc">{rep.accroche}</p>}
        </div>
      </div>

      <div className="pp-main">
        {rep.indicateurs.length > 0 && (
          <div className="pp-carte"><h2>Chiffres clés</h2>
            <div className="pp-grille">
              {rep.indicateurs.map((i) => (
                <div className="pp-kpi" key={i.libelle}><span className="pp-chiffre">{i.texte}</span><i>{i.libelle}</i>{i.nature && <span className="pp-nature">{i.nature}</span>}</div>
              ))}
            </div>
          </div>
        )}

        {rep.points_forts.length > 0 && <div className="pp-carte"><h2>Points forts</h2><ul>{rep.points_forts.map((p) => <li key={p}>{p}</li>)}</ul></div>}

        {rep.description && <div className="pp-carte"><h2>Le projet</h2><p style={{ margin: 0, lineHeight: 1.55, whiteSpace: "pre-line" }}>{rep.description}</p></div>}

        {rep.financement.length > 0 && (
          <div className="pp-carte"><h2>Plan de financement estimé</h2>
            {rep.financement.map((l) => <div className="pp-ligne" key={l.libelle}><span>{l.libelle}</span><b>{l.texte}<Nature n={l.nature} /></b></div>)}
          </div>
        )}

        {rep.logements.length > 0 && (
          <div className="pp-carte"><h2>Logements</h2>
            {rep.logements.map((l) => <div className="pp-ligne" key={l.libelle}><span>{l.libelle}{l.type ? ` · ${l.type}` : ""}</span><b>{l.loyer}<Nature n={l.nature} /></b></div>)}
          </div>
        )}

        {autres.length > 0 && <div className="pp-carte"><h2>Photos</h2><div className="pp-galerie">{autres.map((p) => <img key={p.url} src={p.url} alt="" loading="lazy" />)}</div></div>}

        {rep.risques.length > 0 && <div className="pp-carte"><h2>Points d'attention</h2><ul>{rep.risques.map((p) => <li key={p}>{p}</li>)}</ul></div>}

        <div className="pp-carte">
          {rep.mentions.map((m) => <p className="pp-mention" key={m} style={{ margin: "0 0 6px" }}>{m}</p>)}
          {rep.validite.jusquau && <p className="pp-mention" style={{ margin: 0 }}>Informations valables jusqu'au {dateFr(rep.validite.jusquau)}. L'adresse exacte est communiquée aux investisseurs qualifiés, après engagement de confidentialité.</p>}
        </div>
      </div>

      {(dossier || rdv) && (
        <div className="pp-barre">
          {dossier && <a className="pp-btn pp-btn-or" href={dossier}>Recevoir le dossier complet</a>}
          {rdv && <a className="pp-btn pp-btn-out" href={rdv}>Prendre rendez-vous</a>}
        </div>
      )}
    </div>
  );
}
