// src/Invest/opportunites/PublierOpportunite.jsx — section « Publier » du
// détail d'une opportunité (projet « Opportunités — réseaux sociaux », tâche 8).
//
// Par réseau : le visuel conseillé (image de diffusion au bon format ou
// carrousel, rendus existants), le texte du réseau avec son lien (tâches 5 et
// 7), « Copier », « Télécharger le kit », « Partager depuis le téléphone » et
// « J'ai publié » (déclaration du registre des diffusions, pré-remplie).
// Même accès que la section « Diffusions » : aucun droit, rôle ni page ajouté.
//
// Les décisions sont dans publier.mjs (module pur) ; ici, l'affichage et les
// appels à la base (mêmes fonctions que l'éditeur de supports et les diffusions).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../supabase";
import { useIsMobile } from "../../hooks";
import { LOGO_GROUPE_SYMBOLE } from "../../constants";
import { photosDeVersion } from "./photosOpportunite.js";
import { urlsSignees } from "./photosSupabase.js";
import { normaliserPresentation } from "./supports/presentation.js";
import { construireDonneesPubliques, construireDonneesPlanLots, construireDonneesMemorandum } from "./supports/donneesPubliques.js";
import { construireHtmlImageDiffusion } from "./supports/imageDiffusion.js";
import { construireHtmlCarrousel, modeleCarrousel, disponibiliteCarrousel, hauteurApercuCarrousel } from "./supports/carrousel.js";
import { construireTexteReseau } from "./supports/textesReseaux.js";
import { lireReglages, lireHashtags } from "./supports/reglagesSupabase.js";
import { telechargerBlob, copierTexte } from "./supports/imagePng.js";
import { preparerVisuel, enFichier } from "./supports/kitPublication.js";
import { conserverSupport } from "./supports/fichiersSupports.js";
import { deposerFichier } from "./fichiersSupabase.js";
import { chargerRegistre, enregistrerSupport, enregistrerDiffusion } from "./registreSupabase.js";
import { LIBELLES_CANAUX, ligneDiffusion, proposerCommercialisation } from "./registre.js";
import { gestesDisponibles } from "./transitions.js";
import { changerStatut, aujourdhui } from "./detailOpportunite.js";
import {
  RESEAUX_PUBLIER, reseauPublier, visuelDuReseau, disponibilitePublier, lienDePublication, lienBioInstagram, preRemplirDeclaration,
  modePartage, issuePartage, nomFichierTexte, contenuFichierTexte, contenuKit, libelleSupport, MESSAGE_REPLI_PARTAGE,
} from "./publier.js";

const ROUGE = "#dc2626", VERT = "#16a34a", ORANGE = "#d97706";
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");

/** Aperçu réduit d'un document HTML de taille fixe. */
function Apercu({ html, largeur, hauteur, titre }) {
  const boite = useRef(null);
  const [echelle, setEchelle] = useState(0.25);
  useEffect(() => {
    const maj = () => { const w = boite.current?.clientWidth || 300; setEchelle(Math.min(1, w / largeur)); };
    maj();
    window.addEventListener("resize", maj);
    return () => window.removeEventListener("resize", maj);
  }, [largeur]);
  return (
    <div ref={boite} style={{ width: "100%" }}>
      <div style={{ width: largeur * echelle, height: Math.min(hauteur * echelle, 900), overflow: hauteur * echelle > 900 ? "auto" : "hidden", margin: "0 auto", borderRadius: 8 }}>
        <iframe title={titre} srcDoc={html} style={{ width: largeur, height: hauteur, border: 0, transform: `scale(${echelle})`, transformOrigin: "top left", background: "#fff" }} />
      </div>
    </div>
  );
}

export default function PublierOpportunite({ T, opp, courante, bien, utilisateur, ouvert, onBasculer, version: cle, rafraichir }) {
  return (
    <div id="section-publier" data-section="publier" style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 900, color: T.text }}>Publier sur les réseaux</div>
          <div style={{ fontSize: 12, color: T.textMuted }}>Par réseau : visuel et texte prêts, kit à télécharger, partage depuis le téléphone, « J'ai publié ».</div>
        </div>
        <button type="button" className={`inv-btn ${ouvert ? "inv-btn-out" : "inv-btn-gold"} inv-btn-sm`} aria-expanded={!!ouvert} onClick={onBasculer}>{ouvert ? "Replier" : "Ouvrir"}</button>
      </div>
      {ouvert && <EcranPublier T={T} opp={opp} courante={courante} bien={bien} utilisateur={utilisateur} cle={cle} rafraichir={rafraichir} />}
    </div>
  );
}

function EcranPublier({ T, opp, courante, bien, utilisateur, cle, rafraichir }) {
  const mobile = useIsMobile();
  const jour = aujourdhui();
  const [reglages, setReglages] = useState(null);
  const [hashtags, setHashtags] = useState(null);
  const [urls, setUrls] = useState(null);
  const [reg, setReg] = useState({ ok: true, supports: [], diffusions: [] });
  const [reseauId, setReseauId] = useState("linkedin");
  const [carrousel, setCarrousel] = useState(false);
  const [fichiers, setFichiers] = useState({}); // clé réseau|mode → { etat: "en_cours"|"pret"|"erreur", fichiers, erreur, avertissements }
  const [message, setMessage] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [declaration, setDeclaration] = useState(null); // { canal, cible, date, raisons }
  const zoneTexte = useRef(null);

  // Mêmes lectures que « Préparer les supports » : réglages, hashtags, liens des photos.
  useEffect(() => { let v = true; lireReglages(supabase).then((r) => { if (v) setReglages(r); }); return () => { v = false; }; }, []);
  useEffect(() => { let v = true; lireHashtags(supabase).then((r) => { if (v) setHashtags(r); }); return () => { v = false; }; }, []);
  const photosSource = useMemo(() => photosDeVersion(courante, opp.selection), [courante, opp.selection]);
  const cles = photosSource.map((p) => p.chemin).join("|");
  useEffect(() => {
    let v = true;
    urlsSignees(supabase, photosSource.map((p) => p.chemin)).then((u) => { if (v) setUrls(u || {}); });
    return () => { v = false; };
  }, [cles]); // eslint-disable-line react-hooks/exhaustive-deps
  const chargerReg = useCallback(async () => { setReg(await chargerRegistre(supabase, opp.id)); }, [opp.id]);
  useEffect(() => { chargerReg(); }, [chargerReg, cle]);

  // Données publiques de la version en cours, construites exactement comme dans l'éditeur de supports.
  const params = useMemo(() => {
    const donnees = courante?.donnees || {};
    const conf = normaliserPresentation(opp.selection?.presentation, { opportunite: opp, donnees, photos: photosSource });
    return { opportunite: { ...opp, selection: { ...(opp.selection || {}), presentation: conf } }, version: courante, bien, reglages, urlsPhotos: urls || {}, contact: null };
  }, [opp, courante, bien, reglages, urls, photosSource]);
  const pub = useMemo(() => construireDonneesPubliques(params), [params]);
  const pubPlan = useMemo(() => construireDonneesPlanLots(params), [params]);
  const memo = useMemo(() => construireDonneesMemorandum(params), [params]);
  const modeleCar = useMemo(() => modeleCarrousel(pubPlan), [pubPlan]);
  const dispoCar = useMemo(() => disponibiliteCarrousel(pubPlan), [pubPlan]);

  const pret = reglages !== null && hashtags !== null && urls !== null;
  const dispo = disponibilitePublier({ opportunite: opp, version: courante, pub: memo, aujourdhui: jour });
  const lien = lienDePublication({ opportunite: opp, version: courante, aujourdhui: jour, origine: window.location.origin });
  const reseau = reseauPublier(reseauId);
  const visuel = visuelDuReseau(reseau, { carrousel, disponibilite: dispoCar });
  const texte = useMemo(() => construireTexteReseau(pub, reseau.texte, { filigrane: null, reference: opp.reference, hashtags, lienPage: lien.lien }), [pub, reseau.texte, opp.reference, hashtags, lien.lien]);
  const logoUrl = `${window.location.origin}${LOGO_GROUPE_SYMBOLE}`;
  const cleFichiers = `${reseau.id}|${visuel.mode}|${visuel.variante}`;
  const kit = fichiers[cleFichiers] || null;

  // Le visuel est préparé dès l'ouverture du réseau : « Partager » doit partir sans attente
  // (le navigateur n'autorise le partage que juste après le geste de la personne).
  useEffect(() => {
    if (!pret || !dispo.ok || fichiers[cleFichiers]) return;
    let v = true;
    setFichiers((f) => ({ ...f, [cleFichiers]: { etat: "en_cours" } }));
    preparerVisuel(visuel, { pub, pubPlan, modeleCar, logoUrl, filigrane: null, reference: opp.reference }).then((r) => {
      if (!v) return;
      setFichiers((f) => ({ ...f, [cleFichiers]: r.ok ? { etat: "pret", fichiers: r.fichiers, avertissements: r.avertissements } : { etat: "erreur", erreur: r.erreur, avertissements: r.avertissements } }));
    });
    return () => { v = false; setFichiers((f) => (f[cleFichiers]?.etat === "en_cours" ? (({ [cleFichiers]: _, ...reste }) => reste)(f) : f)); };
  }, [pret, dispo.ok, cleFichiers]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setDeclaration(null); setMessage(null); }, [reseauId, carrousel]);

  // Registre : chaque fichier remis à la personne est un support généré (pas une diffusion).
  const noter = async (type, variante, blob) => {
    const r = await conserverSupport(
      { opportunite: opp, version: courante, type, variante, diffusable: true, auteurId: utilisateur?.id, idSupport: crypto.randomUUID() },
      { fabriquer: async () => blob, deposer: (chemin, b, mime) => deposerFichier(supabase, chemin, b, mime), inserer: (ligne) => enregistrerSupport(supabase, ligne) },
    );
    if (!r.ok) return `Support non enregistré dans le registre : ${r.erreur}${r.avertissement ? ` ${r.avertissement}` : ""}`;
    return r.avertissement || null;
  };
  const blobTexte = () => new Blob([contenuFichierTexte(texte.texte)], { type: "text/plain" });
  const noterKit = async (avecTexte = true) => {
    const erreurs = [];
    for (const f of kit?.fichiers || []) { const e = await noter(f.type, f.variante, f.blob); if (e) erreurs.push(e); }
    if (avecTexte) { const e = await noter("texte", reseau.texte, blobTexte()); if (e) erreurs.push(e); }
    await chargerReg();
    return erreurs;
  };
  const avertissementsKit = () => (kit?.avertissements || []).join(" ");

  const copier = async () => {
    const r = await copierTexte(texte.texte, zoneTexte.current);
    if (!r.ok) { setMessage({ ton: "erreur", texte: "La copie automatique est refusée par le navigateur : le texte est sélectionné, faites Ctrl+C (ou Cmd+C)." }); return; }
    const e = await noter("texte", reseau.texte, blobTexte());
    await chargerReg();
    setMessage(e ? { ton: "erreur", texte: `Texte copié. ${e}` } : { ton: "ok", texte: "Texte copié. Enregistré dans le registre (génération, pas diffusion)." });
  };

  const telechargerKit = async ({ repli = false } = {}) => {
    if (kit?.etat !== "pret") return;
    setOccupe(true);
    for (const f of kit.fichiers) telechargerBlob(f.blob, f.nom);
    telechargerBlob(blobTexte(), nomFichierTexte(opp.reference, reseau.texte));
    let copie = false;
    if (repli) copie = (await copierTexte(texte.texte, zoneTexte.current)).ok;
    const erreurs = await noterKit(true);
    setOccupe(false);
    const debut = repli ? `${MESSAGE_REPLI_PARTAGE}${copie ? "" : " (copie du texte refusée : utilisez le fichier texte téléchargé)"}` : `Kit téléchargé : ${contenuKit(visuel)}.`;
    setMessage({ ton: erreurs.length ? "erreur" : "ok", texte: [debut, avertissementsKit(), ...erreurs].filter(Boolean).join(" ") });
  };

  // Partage depuis le téléphone : fichiers + texte par la feuille de partage du téléphone ; sinon repli
  // (copier le texte + télécharger), jamais d'erreur pour un navigateur sans partage.
  const partager = async () => {
    if (kit?.etat !== "pret") return;
    const aPartager = kit.fichiers.map((f) => enFichier(f.blob, f.nom)).filter(Boolean);
    const nav = typeof navigator !== "undefined" ? navigator : null;
    if (modePartage(nav, aPartager) !== "fichiers") { await telechargerKit({ repli: true }); return; }
    // Texte copié aussi (Instagram ne reprend pas le texte partagé) ; sans attendre, pour que le
    // partage parte dans la foulée du geste (sinon le navigateur le refuse).
    try { nav.clipboard?.writeText?.(texte.texte)?.catch?.(() => {}); } catch { /* le texte part aussi avec le partage */ }
    try {
      await nav.share({ files: aPartager, text: texte.texte, title: opp.titre || opp.reference || "Opportunité" });
    } catch (e) {
      if (issuePartage(e) === "annule") { setMessage({ ton: "info", texte: "Partage annulé." }); return; }
      await telechargerKit({ repli: true }); return;
    }
    setOccupe(true);
    const erreurs = await noterKit(true);
    setOccupe(false);
    setMessage({ ton: erreurs.length ? "erreur" : "ok", texte: ["Partagé depuis le téléphone (texte aussi copié, à coller si le réseau ne le reprend pas). Pensez à « J'ai publié » une fois la publication faite.", avertissementsKit(), ...erreurs].filter(Boolean).join(" ") });
  };

  // « J'ai publié » : déclaration du registre des diffusions pré-remplie (canal, support, version).
  const preRemplissage = (canal) => preRemplirDeclaration({ reseau, canal, supports: reg.supports, versionCouranteId: opp.version_courante_id, visuel, aujourdhui: jour, versionNumero: courante?.numero });
  const ouvrirDeclaration = () => {
    const p = preRemplissage(null);
    setMessage(null);
    setDeclaration(p.ok ? { canal: p.saisie.canal, cible: p.saisie.cible, date: p.saisie.date, raisons: [] } : { erreur: p.raisons });
  };
  const changerCanal = (canal) => { const p = preRemplissage(canal); setDeclaration((d) => ({ ...d, canal, cible: p.ok ? p.saisie.cible : d.cible })); };
  const confirmer = async () => {
    const p = preRemplissage(declaration.canal);
    if (!p.ok) { setDeclaration((d) => ({ ...d, raisons: p.raisons })); return; }
    const saisie = { ...p.saisie, cible: declaration.cible, date: declaration.date };
    const r = ligneDiffusion({ opportunite: opp, supports: reg.supports, version: courante, saisie, auteurId: utilisateur?.id, aujourdhui: jour });
    if (!r.ok) { setDeclaration((d) => ({ ...d, raisons: r.raisons })); return; }
    setOccupe(true);
    const premiere = proposerCommercialisation(opp, reg.diffusions);
    const e = await enregistrerDiffusion(supabase, r.ligne, utilisateur?.id);
    if (!e.ok) { setOccupe(false); setDeclaration((d) => ({ ...d, raisons: [`La base a refusé l'enregistrement : ${e.erreur}`] })); return; }
    let info = `Diffusion enregistrée : ${LIBELLES_CANAUX[saisie.canal]} · ${saisie.cible} · ${libelleSupport(p.support)}.`;
    // Même suite que « J'ai diffusé » : la première diffusion d'une opportunité validée propose la commercialisation.
    if (premiere) {
      const g = gestesDisponibles({ opportunite: opp, version: courante, versionATravailler: null, utilisateur, checklist: null, aujourdhui: jour }).find((x) => x.vers === "en_commercialisation");
      if (g?.possible && window.confirm("C'est la première diffusion de cette opportunité. La passer « en commercialisation » ?")) {
        const t = await changerStatut(supabase, opp, "en_commercialisation", utilisateur?.id);
        info += t.ok ? " L'opportunité est passée en commercialisation." : ` Passage en commercialisation refusé : ${t.erreur}`;
      } else if (g && !g.possible) info += ` Passage en commercialisation impossible : ${g.raisons.join(" ")}`;
      else info += " L'opportunité reste « validée ».";
    }
    setDeclaration(null); setOccupe(false);
    setMessage({ ton: "ok", texte: info });
    await chargerReg(); rafraichir?.();
  };

  const champ = { width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.input, color: T.text, fontSize: 13, boxSizing: "border-box" };
  const lab = { fontSize: 11, fontWeight: 700, color: T.textMuted, display: "block", marginBottom: 4 };

  if (!pret) return <div style={{ fontSize: 13, color: T.textMuted, marginTop: 10 }}>Préparation de l'écran…</div>;
  if (!dispo.ok) {
    return (
      <div role="alert" data-publier-indisponible style={{ marginTop: 10, background: `${ORANGE}14`, border: `1px solid ${ORANGE}`, borderRadius: 10, padding: "10px 14px" }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 4 }}>Publication impossible pour l'instant</div>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: T.text }}>{dispo.raisons.map((r) => <li key={r}>{r}</li>)}</ul>
        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>Seule une version validée, non expirée et complète se publie.</div>
      </div>
    );
  }

  const htmlApercu = visuel.mode === "carrousel"
    ? construireHtmlCarrousel(pubPlan, { logoUrl, filigrane: null, format: visuel.format })
    : construireHtmlImageDiffusion(pub, { logoUrl, filigrane: null, format: visuel.format });
  const hauteurApercu = visuel.mode === "carrousel" ? hauteurApercuCarrousel(modeleCar.visuels.length, visuel.format) : visuel.hauteur;
  const bio = reseau.id === "instagram" ? lienBioInstagram(lien.lien) : "";
  const kitPret = kit?.etat === "pret";

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 12.5, marginBottom: 10, color: lien.lien ? VERT : ORANGE }} data-lien-publication>
        {lien.lien ? `Version ${courante?.numero} validée. Les textes portent le lien de leur réseau : chaque demande indiquera d'où elle vient.` : lien.raison}
      </div>
      <div role="tablist" aria-label="Réseaux" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {RESEAUX_PUBLIER.map((r) => (
          <button key={r.id} type="button" role="tab" aria-selected={r.id === reseau.id} onClick={() => { setReseauId(r.id); setCarrousel(false); }}
            className={`inv-btn ${r.id === reseau.id ? "inv-btn-gold" : "inv-btn-out"} inv-btn-sm`}>{r.libelle}</button>
        ))}
      </div>
      <div role="tabpanel" data-reseau={reseau.id} style={{ display: "grid", gridTemplateColumns: mobile ? "1fr" : "minmax(220px, 300px) 1fr", gap: 16, alignItems: "start" }}>
        <div>
          <div style={lab}>Visuel conseillé</div>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: T.text, marginBottom: 6 }}>{visuel.libelle}</div>
          <Apercu html={htmlApercu} largeur={visuel.largeur} hauteur={hauteurApercu} titre={`Aperçu du visuel ${reseau.libelle}`} />
          {visuel.carrousel.propose && (visuel.carrousel.ok
            ? <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, color: T.text, marginTop: 8 }}>
                <input type="checkbox" checked={carrousel} onChange={(e) => setCarrousel(e.target.checked)} />
                {reseau.carrousel === "pdf" ? `Publier le carrousel en PDF (${visuel.carrousel.nombre} pages)` : `Publier le carrousel (${visuel.carrousel.nombre} images)`}
              </label>
            : <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>{visuel.carrousel.raison}</div>)}
          {kit?.etat === "en_cours" && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>Préparation du visuel…</div>}
          {kit?.etat === "erreur" && <div style={{ fontSize: 12, color: ROUGE, marginTop: 6 }}>{kit.erreur}</div>}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 8 }}>{reseau.conseil}</div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
            <label style={lab} htmlFor="texte-publier">Texte {reseau.libelle}</label>
            <span style={{ fontSize: 11.5, color: texte.trop_long ? ROUGE : T.textMuted }}>{texte.longueur} / {texte.limite} caractères</span>
          </div>
          <textarea id="texte-publier" ref={zoneTexte} readOnly rows={mobile ? 9 : 12} value={texte.texte} style={{ ...champ, resize: "vertical", fontFamily: "inherit", lineHeight: 1.45 }} />
          {bio && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6, wordBreak: "break-all" }}>Lien à mettre dans la bio Instagram : <b style={{ color: T.text }}>{bio}</b></div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <button type="button" className="inv-btn inv-btn-out" onClick={copier} disabled={occupe}>Copier le texte</button>
            <button type="button" className="inv-btn inv-btn-out" onClick={() => telechargerKit()} disabled={occupe || !kitPret} title={contenuKit(visuel)}>Télécharger le kit</button>
            <button type="button" className="inv-btn inv-btn-out" onClick={partager} disabled={occupe || !kitPret}>Partager depuis le téléphone</button>
            <button type="button" className="inv-btn inv-btn-gold" onClick={ouvrirDeclaration} disabled={occupe}>J'ai publié</button>
          </div>
          <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6 }}>Kit : {contenuKit(visuel)}. Télécharger ou partager n'est pas publier : déclarez la publication avec « J'ai publié ».</div>
          {message && <div role="status" style={{ fontSize: 12.5, marginTop: 8, color: message.ton === "ok" ? VERT : message.ton === "erreur" ? ROUGE : T.textMuted }}>{message.texte}</div>}
          {declaration && (declaration.erreur
            ? <div role="alert" style={{ fontSize: 12.5, color: ORANGE, marginTop: 8 }}>{declaration.erreur.join(" ")}</div>
            : (
              <div data-declaration style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: 12, marginTop: 10, display: "grid", gap: 10, gridTemplateColumns: mobile ? "1fr" : "1fr 1fr" }}>
                <div style={{ gridColumn: "1 / -1", fontSize: 13, fontWeight: 800, color: T.text }}>Déclarer la publication {reseau.libelle}</div>
                {reseau.canaux.length > 1 && (
                  <div style={{ gridColumn: "1 / -1" }}><span style={lab}>Où avez-vous publié ?</span>
                    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                      {reseau.canaux.map((c) => (
                        <label key={c} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13, color: T.text }}>
                          <input type="radio" name="canal-publier" checked={declaration.canal === c} onChange={() => changerCanal(c)} />{reseau.cibles[c]}
                        </label>
                      ))}
                    </div></div>
                )}
                <div><label style={lab}>Nom du groupe / destinataire</label>
                  <input className="inv-inp" style={champ} value={declaration.cible} onChange={(e) => setDeclaration((d) => ({ ...d, cible: e.target.value }))} /></div>
                <div><label style={lab}>Date de publication</label>
                  <input className="inv-inp" type="date" max={jour} style={champ} value={declaration.date} onChange={(e) => setDeclaration((d) => ({ ...d, date: e.target.value }))} /></div>
                <div style={{ gridColumn: "1 / -1", fontSize: 12.5, color: T.textMuted }}>
                  Canal : <b style={{ color: T.text }}>{LIBELLES_CANAUX[declaration.canal]}</b> · Support : <b style={{ color: T.text }}>{libelleSupport(preRemplissage(declaration.canal).support)}</b>
                  {preRemplissage(declaration.canal).support?.genere_le ? `, généré le ${dateFr(preRemplissage(declaration.canal).support.genere_le)}` : ""} · Version {courante?.numero}
                </div>
                {declaration.raisons?.length > 0 && <div style={{ gridColumn: "1 / -1", fontSize: 12.5, color: ROUGE }}>{declaration.raisons.join(" ")}</div>}
                <div style={{ gridColumn: "1 / -1", display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="inv-btn inv-btn-gold" disabled={occupe} onClick={confirmer}>{occupe ? "Enregistrement…" : "Confirmer la publication"}</button>
                  <button type="button" className="inv-btn inv-btn-out" disabled={occupe} onClick={() => setDeclaration(null)}>Annuler</button>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
