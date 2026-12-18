// src/Invest/crm/FicheEntete.jsx — en-tête de la fiche client, maquette B « style Salesforce » (projet
// fiche-client-salesforce, tâche 2). Remplace l'ancien bandeau clés (projet simplification-crm, tâche 2).
//
// Trois étages, toujours visibles en haut de la fiche :
//   1. NOM Prénom, « Client · référence de la mission », statut, téléphone et e-mail cliquables, « + N autre(s)
//      mission(s) en cours » (choix de la mission montrée) ; gestes Appeler (tel:) · E-mail (mailto:) · Décaler · ••• ;
//   2. les 6 chiffres de l'en-tête : budget, apport, capacité d'emprunt, conseiller, qui agit, prochaine action (fond
//      rouge et « retard N j » si en retard). Donnée absente : « non renseigné », jamais 0 € ;
//   3. le chemin des 4 phases en chevrons (Mission & stratégie · Recherche · Achat · Suivi), phase courante mise en
//      évidence avec sa jauge, bouton « Cocher « <jalon en cours> » » (absent → bouton grisé, la raison en infobulle) ;
//      dessous : jalons de la phase et dernier échange (date, type, résumé).
//
// AUCUN calcul ici : `tete` = enTeteFiche, `chemin` = cheminFiche, `echange` = dernierEchange (ficheClientVue.mjs, qui
// relit la carte de la frise, jaugePhase, derniersContacts) ; téléphone, e-mail et statut = bandeauClient (ficheOffres.mjs).
// Gestes : AUCUN nouveau. « Décaler » ouvre DecalageDossier (decalageDossier.mjs), « Clôturer » ouvre ClotureDossier
// (clotureDossier.mjs : projet terminé, client renonce, projet abandonné…), « Cocher » appelle enregistrerJalon
// (jalonsEcriture.js → preparerJalon), le geste du bloc « Jalons » de la fiche dossier.
import React, { useEffect, useRef, useState } from "react";
import { BandeauAccueil } from "../styleRenovation.jsx";
import { MARQUE } from "../../constants";
import { Pastille, dateFr, ROUGE, ORANGE } from "./ui";
import DecalageDossier from "./DecalageDossier";
import ClotureDossier from "./ClotureDossier";
import { STATUTS_DECALABLES, LIBELLE_GESTE_REPRENDRE } from "./decalageDossier";
import { enregistrerJalon } from "./jalonsEcriture";

const VERT = "#15803D", BLEU = "#1D4ED8";
const CSS = `
  .fiche-cles{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:0;margin-top:8px;border-radius:12px;overflow:hidden}
  .fiche-cle{min-width:0;padding:10px 16px;border-left:1px solid var(--fiche-cles-bord)}
  .fiche-cle:first-child{border-left:0}
  .fiche-chevrons{display:flex;flex:1;min-width:0}
  .fiche-chevron{flex:1;min-width:0;height:40px;display:flex;align-items:center;justify-content:center;gap:6px;padding:0 18px;font-size:13px;font-weight:700;
    clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%,14px 50%);margin-left:-8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .fiche-chevron:first-child{margin-left:0;clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%);border-radius:6px 0 0 6px}
  .fiche-chevron:last-child{clip-path:polygon(0 0,100% 0,100% 100%,0 100%,14px 50%);border-radius:0 6px 6px 0}
  @media (max-width:1100px){.fiche-cles{grid-template-columns:repeat(3,minmax(0,1fr))}.fiche-cle:nth-child(3n+1){border-left:0}.fiche-cle:nth-child(n+4){border-top:1px solid var(--fiche-cles-bord)}}
  @media (max-width:767px){.fiche-cles{grid-template-columns:1fr 1fr}.fiche-cle{border-left:0!important;border-top:1px solid var(--fiche-cles-bord)}
    .fiche-chevrons{flex-direction:column;gap:4px}.fiche-chevron{clip-path:none!important;margin-left:0;border-radius:6px!important;height:34px}}
  /* Téléphone (invest-mobile, tâche 8) : lignes du menu des autres actions à 44 px, pour le doigt. */
  @media (max-width:767px){.fiche-menu-ligne{min-height:44px}}
`;

/** Bouton rapide vers une coordonnée : lien actif, ou bouton désactivé avec l'explication en infobulle. */
function Rapide({ lien, manque, libelle, style }) {
  if (lien) return <a className="inv-btn inv-btn-out inv-btn-sm" href={lien} style={{ ...style, textDecoration: "none" }}>{libelle}</a>;
  return <span title={manque} style={{ display: "inline-flex" }}><button className="inv-btn inv-btn-out inv-btn-sm" disabled aria-label={`${libelle} : ${manque}`} style={{ ...style, opacity: 0.5, cursor: "not-allowed" }}>{libelle}</button></span>;
}

/** Un des 6 chiffres : petit libellé, valeur en gras ; valeur absente écrite en orange (« non renseigné »), jamais 0. */
function Chiffre({ T, c, sous }) {
  const retard = c.cle === "prochaine_action" && c.enRetard;
  return (
    <div className="fiche-cle" data-chiffre={c.cle} data-renseigne={c.renseigne ? "oui" : "non"} title={`Source : ${c.source}`}
      style={{ background: retard ? "#FEF2F2" : undefined }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: retard ? "#991B1B" : T.textMuted }}>{c.libelle}</div>
      <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2, overflowWrap: "anywhere", color: retard ? "#B91C1C" : c.renseigne ? T.text : c.texte === "lecture impossible" ? ROUGE : ORANGE }}>{c.texte}</div>
      {c.detail && <div data-retard={retard ? c.retardJours ?? "?" : undefined} style={{ fontSize: 12, fontWeight: retard ? 800 : 600, color: retard ? "#B91C1C" : T.textMuted }}>{c.detail}</div>}
      {sous && <div style={{ fontSize: 12, fontWeight: 600, color: T.textMuted, overflowWrap: "anywhere" }}>{sous}</div>}
    </div>
  );
}

const STYLE_CHEVRON = {
  fait: { background: VERT, color: "#fff" },
  en_cours: { background: BLEU, color: "#fff" },
  a_venir: { background: "#E2E8F0", color: "#334155" },
  inconnu: { background: "#F1F5F9", color: "#64748B" },
};

/** Jalon de la phase : ✓ fait (date), ● en cours, ○ à venir. */
function Jalon({ j }) {
  const fait = j.etat === "fait" || j.etat === "sans_objet";
  const signe = fait ? "✓" : j.enCours ? "●" : "○";
  const couleur = fait ? VERT : j.enCours ? BLEU : "#334155";
  return (
    <span data-jalon-fiche={j.cle} title={j.source || undefined} style={{ color: couleur, fontWeight: j.enCours ? 700 : 500 }}>
      {signe} {j.libelle}{j.etat === "sans_objet" ? " (sans objet)" : j.date && fait ? ` ${dateFr(j.date).slice(0, 5)}` : ""}{j.enCours ? " (en cours)" : ""}
    </span>
  );
}

export default function FicheEntete({ T, tete, chemin, echange, bandeau, dossier = null, missions = [], onChoisirMission, autresTexte = null,
  actionsMenu = [], profil = null, monId = "", aujourdhui, onChange }) {
  const [ouvert, setOuvert] = useState(false);
  const [geste, setGeste] = useState(null);           // null | "decaler" | "reprendre" | "cloturer"
  const [coche, setCoche] = useState(null);           // { date, commentaire } quand le formulaire du jalon est ouvert
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState("");
  const zone = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const ferme = (e) => { if (zone.current && !zone.current.contains(e.target)) setOuvert(false); };
    const echap = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("mousedown", ferme); document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", ferme); document.removeEventListener("keydown", echap); };
  }, [ouvert]);
  // Changement de mission montrée : formulaires refermés.
  useEffect(() => { setGeste(null); setCoche(null); setMessage(""); }, [dossier?.id]);

  const b = bandeau;
  const clair = { background: "rgba(255,255,255,0.10)", border: "1px solid rgba(247,241,229,0.30)", color: MARQUE.creme };
  const lienClair = { color: MARQUE.creme, fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 2 };
  const decale = !!tete.decalage?.decale;
  const decalable = !!dossier && STATUTS_DECALABLES.includes(dossier.statut);
  const raisonPasDecaler = !dossier ? "aucune mission à décaler" : "mission close ou abandonnée : rien à décaler";

  const sous = (
    <span style={{ display: "flex", gap: "4px 12px", flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
      <span data-reference={tete.reference || ""}>Client · {tete.reference || dossier?.reference || "aucune mission"}</span>
      <Pastille couleur="#9db8ff">{b.statut}</Pastille>
      {b.telephone.lien ? <a href={b.telephone.lien} style={lienClair}>{b.telephone.valeur}</a>
        : <span title={b.telephone.manque} style={{ color: "#fcd34d" }}>{b.telephone.valeur || "Téléphone non renseigné"}</span>}
      {b.email.lien ? <a href={b.email.lien} style={lienClair}>{b.email.valeur}</a>
        : <span title={b.email.manque} style={{ color: "#fcd34d" }}>{b.email.valeur || "E-mail non renseigné"}</span>}
      {autresTexte && <span data-autres-missions="oui" style={{ fontWeight: 700 }}>{autresTexte}</span>}
      {missions.length > 1 && (
        <select className="inv-sel" aria-label="Mission montrée dans l'en-tête" value={dossier?.id || ""} onChange={(e) => onChoisirMission?.(e.target.value)}
          style={{ fontSize: 12, padding: "2px 6px", maxWidth: 220 }}>
          {missions.map((m) => <option key={m.id} value={m.id}>{m.reference}{m.libelle ? ` · ${m.libelle}` : ""}</option>)}
        </select>
      )}
    </span>
  );

  const cocher = async () => {
    if (!chemin.bouton || !chemin.cochage) return;
    setEnvoi(true); setMessage("");
    const { erreur } = await enregistrerJalon({ cochage: chemin.cochage, cle: chemin.bouton.jalon, etat: "fait", date: coche?.date || aujourdhui,
      commentaire: coche?.commentaire, monId, aujourdhui });
    setEnvoi(false);
    if (erreur) { setMessage(erreur); return; }
    setMessage(`« ${chemin.enCours?.libelle ?? chemin.bouton.jalon} » coché.`);
    setCoche(null);
    onChange?.();
  };
  const finGeste = (phrase) => { setGeste(null); if (phrase) setMessage(phrase); onChange?.(); };

  const quiSous = tete.carte?.etape ? `Étape : ${tete.carte.etape}` : null;

  return (
    <div style={{ marginBottom: 14 }} data-entete-fiche="oui">
      <style>{CSS}</style>
      <BandeauAccueil titre={tete.nom} sous={sous} actions={(
        <>
          <Rapide lien={b.telephone.lien} manque={b.telephone.manque} libelle="Appeler" style={clair} />
          <Rapide lien={b.email.lien} manque={b.email.manque} libelle="E-mail" style={clair} />
          {decalable
            ? <button className="inv-btn inv-btn-out inv-btn-sm" style={clair} data-geste-entete="decaler" aria-expanded={!!geste && geste !== "cloturer"}
                title={decale ? `${tete.decalage.libelle} — ${LIBELLE_GESTE_REPRENDRE} ou changer la date` : "Le client retravaille son dossier : la carte reste dans sa phase, grisée, jusqu'à la date de reprise"}
                onClick={() => setGeste((g) => (g && g !== "cloturer" ? null : decale ? "reprendre" : "decaler"))}>{decale ? "Décalé ▸ Reprendre" : "Décaler"}</button>
            : <span title={raisonPasDecaler} style={{ display: "inline-flex" }}><button className="inv-btn inv-btn-out inv-btn-sm" disabled aria-label={`Décaler : ${raisonPasDecaler}`} style={{ ...clair, opacity: 0.5, cursor: "not-allowed" }}>Décaler</button></span>}
          <div ref={zone} style={{ position: "relative" }}>
            <button className="inv-btn inv-btn-out inv-btn-sm" style={clair} aria-haspopup="menu" aria-expanded={ouvert} aria-label="Autres actions" onClick={() => setOuvert((v) => !v)}>•••</button>
            {ouvert && (
              <div role="menu" style={{ position: "absolute", right: 0, top: "calc(100% + 4px)", zIndex: 20, minWidth: 240, background: T.surface || T.card, border: `1px solid ${T.border}`, borderRadius: 10, boxShadow: "0 8px 24px rgba(0,0,0,.18)", padding: 4 }}>
                {actionsMenu.map((a) => (
                  <button key={a.cle} className="fiche-menu-ligne" role="menuitem" disabled={!!a.indisponible} title={a.indisponible || undefined}
                    onClick={() => { setOuvert(false); if (a.cle === "cloturer") setGeste("cloturer"); else a.onClick?.(); }}
                    style={{ display: "block", width: "100%", textAlign: "left", border: 0, background: "none", padding: "8px 10px", borderRadius: 7, fontSize: 13, fontWeight: 700,
                      color: a.indisponible ? T.textMuted : T.text, cursor: a.indisponible ? "not-allowed" : "pointer" }}>
                    {a.libelle}{a.indisponible && <span style={{ display: "block", fontSize: 11, fontWeight: 500 }}>{a.indisponible}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </>
      )} />

      <div className="fiche-cles" data-bandeau-cles="oui"
        style={{ "--fiche-cles-bord": T.rowBorder || T.border, background: T.card || T.surface, border: `1px solid ${T.border}` }}>
        {tete.chiffres.map((c) => <Chiffre key={c.cle} T={T} c={c} sous={c.cle === "qui_agit" ? quiSous : null} />)}
      </div>

      {/* Gestes existants ouverts sur place sous l'en-tête : décaler / reprendre, clôturer. */}
      {geste && dossier && (
        <div data-geste-ouvert={geste} style={{ marginTop: 8, padding: 10, borderRadius: 12, border: `1px solid ${T.border}`, background: T.card || T.surface }}>
          {geste === "cloturer"
            ? <ClotureDossier T={T} dossier={dossier} profil={profil} aujourdhui={aujourdhui} bandeau={false} modeInitial="cloturer" onFermer={() => setGeste(null)} onEnregistre={finGeste} />
            : <DecalageDossier T={T} dossier={dossier} monId={monId} aujourdhui={aujourdhui} modeInitial={decale ? null : "decaler"} onFermer={() => setGeste(null)} onEnregistre={finGeste} />}
        </div>
      )}

      <Chemin T={T} chemin={chemin} echange={echange} coche={coche} setCoche={setCoche} envoi={envoi} onCocher={cocher} aujourdhui={aujourdhui} />
      {message && <div role="status" style={{ marginTop: 6, fontSize: 12.5, padding: "6px 10px", borderRadius: 8, background: T.accentBg || "#EFF6FF", color: T.text, overflowWrap: "anywhere" }}>{message}</div>}
    </div>
  );
}

/** Chemin des 4 phases + bouton du jalon en cours + jalons de la phase + dernier échange. */
function Chemin({ T, chemin, echange, coche, setCoche, envoi, onCocher, aujourdhui }) {
  const c = chemin;
  const raisonEtat = c.etat === "illisible" ? <span style={{ color: ROUGE }}>Phase : lecture impossible — {c.raison}</span>
    : c.etat === "chargement" ? <span style={{ color: T.textMuted }}>Lecture des jalons…</span>
      : c.etat === "hors_frise" ? <span style={{ color: T.textMuted }}>Pas encore dans la frise : {c.raison}</span>
        : c.etat === "indeterminee" ? <span style={{ color: ORANGE }}>Phase indéterminée — {c.raison}</span>
          : c.etat === "archive" ? <span style={{ color: T.textMuted }}>{c.raison}</span> : null;
  const texteEchange = echange.etat === "illisible" ? echange.texte : `Dernier échange : ${echange.texte}`;
  return (
    <div data-chemin-fiche={c.etat} style={{ marginTop: 8, background: T.card || T.surface, border: `1px solid ${T.border}`, borderRadius: 12, padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div className="fiche-chevrons" role="list" aria-label="Phases du dossier">
          {c.phases.map((p) => (
            <div key={p.cle} role="listitem" className="fiche-chevron" data-phase={p.cle} data-etat={p.etat} aria-current={p.etat === "en_cours" ? "step" : undefined}
              title={p.etat === "inconnu" ? "phase non calculée" : undefined} style={STYLE_CHEVRON[p.etat] ?? STYLE_CHEVRON.inconnu}>
              {p.etat === "fait" ? "✓ " : ""}{p.libelle}{p.jauge ? ` · ${p.jauge}` : ""}
            </div>
          ))}
        </div>
        {c.bouton
          ? <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" data-cocher-jalon={c.bouton.jalon} disabled={envoi} aria-expanded={!!coche}
              onClick={() => setCoche((x) => (x ? null : { date: aujourdhui, commentaire: "" }))} style={{ height: 40 }}>✓ {c.bouton.libelle}</button>
          : <span title={c.boutonAbsent || undefined} style={{ display: "inline-flex" }}>
              <button type="button" className="inv-btn inv-btn-sm" disabled data-cocher-absent="oui" aria-label={`Cocher un jalon : ${c.boutonAbsent}`} style={{ height: 40, opacity: 0.55, cursor: "not-allowed" }}>✓ Cocher un jalon</button>
            </span>}
      </div>
      {coche && c.bouton && (
        <div data-cocher-formulaire="oui" style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap", fontSize: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 3, color: T.textMuted, fontWeight: 700 }}>Atteint le
            <input type="date" className="inv-inp" max={aujourdhui} value={coche.date || ""} onChange={(e) => setCoche({ ...coche, date: e.target.value })} disabled={envoi} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 3, color: T.textMuted, fontWeight: 700, flex: 1, minWidth: 180 }}>Commentaire (facultatif)
            <input type="text" className="inv-inp" maxLength={1000} value={coche.commentaire} onChange={(e) => setCoche({ ...coche, commentaire: e.target.value })} disabled={envoi} style={{ textAlign: "left" }} />
          </label>
          <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" onClick={onCocher} disabled={envoi}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
          <button type="button" className="inv-btn inv-btn-sm" onClick={() => setCoche(null)} disabled={envoi}>Annuler</button>
        </div>
      )}
      <div style={{ display: "flex", gap: "6px 22px", fontSize: 13, color: "#334155", flexWrap: "wrap" }}>
        {c.jalons.length > 0 && <span><b>Jalons de la phase :</b></span>}
        {c.jalons.map((j) => <Jalon key={j.cle} j={j} />)}
        {raisonEtat}
        <span data-dernier-echange={echange.etat} style={{ color: echange.etat === "illisible" ? ROUGE : T.textMuted }}>· {texteEchange}</span>
      </div>
    </div>
  );
}
