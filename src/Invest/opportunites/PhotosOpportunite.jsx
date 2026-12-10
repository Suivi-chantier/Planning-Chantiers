// src/Invest/opportunites/PhotosOpportunite.jsx — section « Photos » de l'écran
// détail d'une opportunité (tâche 9) : choisir parmi les photos et plans du
// bien, ordonner, désigner la principale, cocher les droits de diffusion et
// noter l'origine. À la sélection, la photo est COPIÉE (2000 px max, JPEG) dans
// le bucket privé `invest-opportunites` ; l'affichage passe par des liens
// signés. Les règles sont dans photosOpportunite.mjs.
// Tâche 3b (réseaux sociaux) : « Ajouter depuis l'ordinateur » et « Ajouter
// depuis Google Drive » déposent l'image dans le dossier Photos du bien, puis la
// copient dans l'opportunité comme une photo du bien (règles : importPhotos.mjs).
// Tâche P2 (réseaux sociaux) : nature choisie à l'import — « Photo réelle » (défaut)
// ou « Visuel de projection » (rendu 3D, home staging virtuel, croquis). Un rendu
// porte un badge « Projection » et la mention incrustée (règles : natureVisuel.mjs).
// Tâche P2b : un visuel de projection peut être désigné photo principale ; la
// sélection doit garder au moins une photo réelle (checklist).
// Tâche P3 (réseaux sociaux) : sur une photo RÉELLE, l'administrateur peut
// « Générer un rendu après travaux (essai IA) » (RenduIaPanneau.jsx, règles :
// renduIa.mjs) ; le rendu gardé est un visuel de projection comme un import.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../supabase";
import {
  photosCandidates, photosDeSelection, normaliser, ajouterPhoto, retirerPhoto, deplacerPhoto, designerPrincipale, majPhoto,
  evaluerPhotos, peutAjouter, ORIGINES, MAX_PHOTOS,
} from "./photosOpportunite.js";
import { chargerFichiersBien, urlsSignees, urlsFichiersBien, copierPhoto, enregistrerPhotos, supprimerCopie } from "./photosSupabase.js";
import { ACCEPT_INPUT, importPossible } from "./importPhotos.js";
import { NATURES, NATURE_DEFAUT, estProjection, natureDe, BADGE_PROJECTION, MENTION_PROJECTION } from "./natureVisuel.js";
import { importerPhotos, fichiersDepuisDrive, fichiersDepuisOrdinateur } from "./importPhotosSupabase.js";
import { renduProposable, LIBELLE_BOUTON_RENDU_IA } from "./renduIa.js";
import RenduIaPanneau from "./RenduIaPanneau.jsx";
import {
  getGoogleDriveConfig, driveConfigure, ensureGoogleDriveLibrariesLoaded, explicationDriveNonPret, demanderJetonGoogle, ouvrirPickerImages,
} from "../googleDrive.js";

const ROUGE = "#dc2626", VERT = "#16a34a", VIOLET = "#6d28d9";

/** Badge « Projection » d'un visuel de projection (affiché partout dans l'éditeur). */
export function BadgeProjection({ style }) {
  return (
    <span data-nature="projection" title={MENTION_PROJECTION}
      style={{ display: "inline-block", fontSize: 10.5, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase", color: "#fff", background: VIOLET, borderRadius: 99, padding: "2px 8px", ...style }}>
      {BADGE_PROJECTION}
    </span>
  );
}

export default function PhotosOpportunite({ T, opp, bien, modifiable, auteurId, role = null, onChange }) {
  const photos = useMemo(() => normaliser(photosDeSelection(opp.selection)), [opp.selection]);
  const [urls, setUrls] = useState({});
  const [fichiers, setFichiers] = useState(null); // null = pas encore chargés
  const [apercus, setApercus] = useState({});
  const [choix, setChoix] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");
  const [nature, setNature] = useState(NATURE_DEFAUT); // nature des prochaines images importées (tâche P2)
  const [renduPour, setRenduPour] = useState(null); // chemin de la photo réelle dont on prépare un rendu IA (tâche P3)
  const inputRef = useRef(null);
  const jetonRef = useRef("");

  const cheminsKey = photos.map((p) => p.chemin).join("|");
  useEffect(() => {
    let vivant = true;
    urlsSignees(supabase, photos.map((p) => p.chemin)).then((u) => { if (vivant) setUrls(u); });
    return () => { vivant = false; };
  }, [cheminsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const rechargerFichiersBien = useCallback(async () => {
    const noms = await chargerFichiersBien(supabase, bien.id);
    setFichiers(noms);
    setApercus(await urlsFichiersBien(supabase, bien.id, noms));
  }, [bien?.id]);
  const ouvrirChoix = useCallback(async () => {
    setChoix(true);
    if (fichiers !== null) return;
    await rechargerFichiersBien();
  }, [fichiers, rechargerFichiersBien]);

  const candidates = useMemo(() => photosCandidates({ bien, fichiers: fichiers || [] }), [bien, fichiers]);
  const dejaPrises = new Set(photos.map((p) => p.source).filter(Boolean));
  const evaluation = evaluerPhotos(opp.selection);

  const sauver = async (suite, avant = opp) => {
    const r = await enregistrerPhotos(supabase, avant, suite, auteurId);
    if (!r.ok) setErreur(r.erreur);
    return r.ok;
  };
  const agir = async (f) => {
    setOccupe(true); setErreur("");
    try { await f(); } finally { setOccupe(false); }
    onChange?.();
  };

  const choisir = (c) => agir(async () => {
    if (!peutAjouter(photos)) { setErreur(`Au plus ${MAX_PHOTOS} photos.`); return; }
    const copie = await copierPhoto(supabase, { opportuniteId: opp.id, bienId: bien.id, candidate: c });
    if (copie.erreur) { setErreur(copie.erreur); return; }
    // Un fichier du dossier « projections » du bien reste un visuel de projection (même nature que sa copie, qui porte la mention).
    const ok = await sauver(ajouterPhoto(photos, { chemin: copie.chemin, source: c.cle, nature: natureDe(c) }));
    if (!ok) await supprimerCopie(supabase, copie.chemin);
  });
  const modifier = (suite) => agir(() => sauver(suite));

  // ─── Ajout depuis l'ordinateur / le téléphone ou Google Drive (tâche 3b) ───
  const ajout = importPossible({ modifiable, photos });
  const importer = (preparer) => agir(async () => {
    setInfo("");
    const liste = await preparer();
    if (!liste.length) return;
    const projection = nature === "projection";
    const r = await importerPhotos(supabase, { opp, bien, modifiable, fichiers: liste, auteurId, maintenant: Date.now(), nature });
    if (r.erreurs.length) setErreur(r.erreurs.join(" "));
    if (r.ajoutees) setInfo(projection
      ? `${r.ajoutees} visuel(s) de projection ajouté(s) (dossier Projections du bien), avec la mention « ${MENTION_PROJECTION} ». Pensez à cocher les droits et l'origine.`
      : `${r.ajoutees} photo(s) ajoutée(s) au dossier Photos du bien et à l'opportunité. Pensez à cocher les droits et l'origine.`);
    if (r.deposees) { if (choix) await rechargerFichiersBien(); else setFichiers(null); }
  });
  const choisirSurOrdinateur = (e) => {
    const liste = fichiersDepuisOrdinateur(e.target.files);
    e.target.value = ""; // permet de rechoisir le même fichier
    if (liste.length) importer(async () => liste);
  };
  // Les scripts Google sont préparés à l'avance (comme pour les liens Drive du
  // bien) : la fenêtre d'autorisation doit s'ouvrir directement au clic.
  const [drivePret, setDrivePret] = useState(false);
  const preparerDrive = useCallback(() => ensureGoogleDriveLibrariesLoaded().then(() => setDrivePret(true)), []);
  useEffect(() => {
    if (!modifiable || !driveConfigure()) return;
    preparerDrive().catch(() => {});
  }, [modifiable, preparerDrive]);
  const ouvrirDrive = async () => {
    setErreur(""); setInfo("");
    const cfg = getGoogleDriveConfig();
    const explication = explicationDriveNonPret({ configure: driveConfigure(cfg), pret: drivePret });
    if (explication) {
      setErreur(explication);
      if (driveConfigure(cfg) && !drivePret) preparerDrive().catch((e) => setErreur(e?.message || "Impossible de préparer Google Drive."));
      return;
    }
    setOccupe(true);
    try {
      const jeton = jetonRef.current || await demanderJetonGoogle({ clientId: cfg.clientId, consentement: true });
      jetonRef.current = jeton;
      ouvrirPickerImages({
        jeton, apiKey: cfg.apiKey, appId: cfg.appId,
        onChoisis: (docs) => importer(() => fichiersDepuisDrive(docs, jeton)),
      });
    } catch (e) {
      setErreur(e?.message || "Impossible d'ouvrir Google Drive.");
    } finally { setOccupe(false); }
  };

  const bouton = { padding: "2px 8px" };
  return (
    <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 10, alignItems: "center" }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: T.text }}>Photos</div>
        <span style={{ fontSize: 12, fontWeight: 800, color: evaluation.selectionnees.ok && evaluation.droits.ok ? VERT : ROUGE }}>
          {photos.length} sélectionnée(s){evaluation.droits.ok ? " · droits vérifiés" : evaluation.droits.detail ? ` · ${evaluation.droits.detail}` : ""}
        </span>
      </div>
      {erreur && <div role="alert" style={{ color: ROUGE, fontSize: 13, marginBottom: 8 }}>{erreur}</div>}
      {info && <div role="status" style={{ color: VERT, fontSize: 13, marginBottom: 8 }}>{info}</div>}
      {photos.length === 0 && <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 8 }}>Aucune photo sélectionnée. Les photos choisies sont copiées (2000 px au plus) pour les supports de diffusion.</div>}
      {!evaluation.reelle.ok && photos.length > 0 && <div role="alert" style={{ color: ROUGE, fontSize: 12.5, marginBottom: 8 }}>Au moins une photo réelle est nécessaire : {evaluation.reelle.detail}.</div>}

      <div style={{ display: "grid", gap: 10 }}>
        {photos.map((p, i) => (
          <div key={p.chemin} style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap", border: `1px solid ${T.border}`, borderRadius: 10, padding: 8 }}>
            {urls[p.chemin]
              ? <img src={urls[p.chemin]} alt={estProjection(p) ? `Visuel de projection ${p.ordre}` : `Photo ${p.ordre}`} style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 8, outline: estProjection(p) ? `2px solid ${VIOLET}` : "none" }} />
              : <div style={{ width: 120, height: 90, borderRadius: 8, background: T.input, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: T.textMuted }}>Chargement…</div>}
            <div style={{ flex: 1, minWidth: 220, display: "grid", gap: 6 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: T.text, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                #{p.ordre}{p.principale ? " · photo principale" : ""}{estProjection(p) && <BadgeProjection />}
              </div>
              {estProjection(p) && <div style={{ fontSize: 11.5, color: T.textMuted }}>Visuel de projection : mention « {MENTION_PROJECTION} » incrustée sur chaque support, y compris en photo principale.</div>}
              <label style={{ fontSize: 12.5, color: T.text, display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={p.droits_verifies} disabled={!modifiable || occupe} onChange={(e) => modifier(majPhoto(photos, p.chemin, { droits_verifies: e.target.checked }))} />
                Droits de diffusion vérifiés
              </label>
              <label style={{ fontSize: 12.5, color: T.textMuted, display: "flex", gap: 6, alignItems: "center" }}>
                Origine
                <select className="inv-sel" value={p.origine || ""} disabled={!modifiable || occupe} onChange={(e) => modifier(majPhoto(photos, p.chemin, { origine: e.target.value || null }))}>
                  <option value="">À noter</option>
                  {ORIGINES.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
                </select>
              </label>
              {modifiable && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button className="inv-btn inv-btn-out inv-btn-sm" style={bouton} disabled={occupe || i === 0} aria-label="Monter" onClick={() => modifier(deplacerPhoto(photos, p.chemin, -1))}>↑</button>
                  <button className="inv-btn inv-btn-out inv-btn-sm" style={bouton} disabled={occupe || i === photos.length - 1} aria-label="Descendre" onClick={() => modifier(deplacerPhoto(photos, p.chemin, 1))}>↓</button>
                  <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe || p.principale} title={estProjection(p) ? `Visuel de projection en photo principale : la mention « ${MENTION_PROJECTION} » reste incrustée partout.` : undefined} onClick={() => modifier(designerPrincipale(photos, p.chemin))}>Photo principale</button>
                  {renduProposable({ role, photo: p, modifiable, places: ajout.places }).ok && (
                    <button className="inv-btn inv-btn-out inv-btn-sm" data-rendu-ia="bouton" disabled={occupe || renduPour === p.chemin} onClick={() => { setInfo(""); setErreur(""); setRenduPour(p.chemin); }}>{LIBELLE_BOUTON_RENDU_IA}</button>
                  )}
                  <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={() => { if (window.confirm("Retirer cette photo de la sélection ? Sa copie sera supprimée, sauf si une version validée l'utilise (l'original du bien n'est jamais touché).")) modifier(retirerPhoto(photos, p.chemin)); }}>Retirer</button>
                </div>
              )}
              {renduPour === p.chemin && renduProposable({ role, photo: p, modifiable, places: ajout.places }).ok && (
                <RenduIaPanneau T={T} opp={opp} bien={bien} photo={p} url={urls[p.chemin]} modifiable={modifiable} auteurId={auteurId}
                  onFermer={() => setRenduPour(null)}
                  onGarde={(message) => { setRenduPour(null); setInfo(message); setFichiers(null); onChange?.(); }} />
              )}
            </div>
          </div>
        ))}
      </div>

      {modifiable && (
        <fieldset style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: "6px 10px", marginTop: 10, display: "flex", gap: 14, flexWrap: "wrap" }} disabled={!ajout.ok || occupe}>
          <legend style={{ fontSize: 12, fontWeight: 700, color: T.text, padding: "0 4px" }}>Nature des images à ajouter</legend>
          {NATURES.map((n) => (
            <label key={n.valeur} title={n.aide} style={{ fontSize: 12.5, color: T.text, display: "flex", gap: 6, alignItems: "center" }}>
              <input type="radio" name={`nature-${opp.id}`} value={n.valeur} checked={nature === n.valeur} onChange={() => setNature(n.valeur)} />
              {n.libelle}{n.valeur === "projection" && <BadgeProjection style={{ marginLeft: 2 }} />}
            </label>
          ))}
          {nature === "projection" && <div style={{ flexBasis: "100%", fontSize: 11.5, color: T.textMuted }}>Rendu 3D d'architecte, home staging virtuel, croquis, perspective « après travaux ». La mention « {MENTION_PROJECTION} » sera incrustée ; ce visuel ne pourra jamais devenir une photo réelle.</div>}
        </fieldset>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <button className="inv-btn inv-btn-out" disabled={occupe || !ajout.ok} title={ajout.raison || "JPEG, PNG ou WebP, 20 Mo au plus par photo"} onClick={() => inputRef.current?.click()}>Ajouter depuis l'ordinateur</button>
        <button className="inv-btn inv-btn-out" disabled={occupe || !ajout.ok} title={ajout.raison || "Images JPEG, PNG ou WebP de votre Google Drive"} onClick={ouvrirDrive}>Ajouter depuis Google Drive</button>
        <input ref={inputRef} type="file" accept={ACCEPT_INPUT} multiple style={{ display: "none" }} disabled={!ajout.ok} onChange={choisirSurOrdinateur} />
      </div>
      {modifiable && ajout.raison && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>{ajout.raison}</div>}
      {modifiable && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 6 }}>{nature === "projection" ? "Le visuel ajouté est aussi rangé dans le dossier « projections » du bien." : "La photo ajoutée est aussi rangée dans le dossier Photos du bien."}</div>}

      {modifiable ? (
        <div style={{ marginTop: 10 }}>
          {!choix
            ? <button className="inv-btn inv-btn-gold" disabled={occupe || !peutAjouter(photos)} onClick={ouvrirChoix}>Choisir parmi les photos du bien</button>
            : (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>Photos et plans du bien</div>
                  <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setChoix(false)}>Fermer</button>
                </div>
                {fichiers === null && <div style={{ fontSize: 13, color: T.textMuted }}>Chargement…</div>}
                {fichiers !== null && candidates.length === 0 && <div style={{ fontSize: 13, color: T.textMuted }}>Le bien n'a aucune photo ni plan (dossier investisseur ou documents).</div>}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8 }}>
                  {candidates.map((c) => {
                    const prise = dejaPrises.has(c.cle);
                    const src = c.url || apercus[c.fichier];
                    return (
                      <button key={c.cle} type="button" disabled={occupe || prise} onClick={() => choisir(c)}
                        style={{ textAlign: "left", border: `1px solid ${T.border}`, borderRadius: 8, padding: 4, background: "transparent", cursor: prise ? "default" : "pointer", opacity: prise ? 0.5 : 1 }}>
                        {src ? <img src={src} alt="" loading="lazy" style={{ width: "100%", height: 80, objectFit: "cover", borderRadius: 6 }} />
                          : <div style={{ height: 80, borderRadius: 6, background: T.input }} />}
                        <div style={{ fontSize: 11.5, color: T.text, marginTop: 4, wordBreak: "break-word" }}>{c.libelle}{c.type === "plan" ? " (plan)" : ""}{estProjection(c) && <BadgeProjection style={{ marginLeft: 4 }} />}</div>
                        <div style={{ fontSize: 11, color: T.textMuted }}>{prise ? "Déjà sélectionnée" : occupe ? "…" : "Copier dans l'opportunité"}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      ) : <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>La sélection est verrouillée à ce statut.</div>}
    </div>
  );
}
