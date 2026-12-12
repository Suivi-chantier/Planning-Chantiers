// PhotosOperation — onglet « Photo » de la page Opération (projet
// refonte-page-operation-fiche-chantier, tâche 5).
//
// LECTURE SEULE. Toutes les photos que montrent les fiches chantier des
// logements de l'opération, groupées par logement puis par jour :
//   - la photo du bâtiment (phasages.photo_batiment, comme la fiche) ;
//   - les « Photos des équipes » (table rapports, comme la fiche) ;
//   - les preuves images jointes aux étapes du cycle de vie (bucket privé des
//     documents chantier, URL signée comme sur la fiche).
// Aucun nouveau stockage, aucune écriture. Vignettes réduites (photoTransform)
// et chargement paresseux ; les photos s'affichent par paquets.
// Droits : l'onglet n'existe que pour ceux qui ouvrent les fiches chantier.
import React, { useState, useEffect, useMemo } from "react";
import { supabase, photoTransform } from "../supabase";
import { FONT, RADIUS } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW, MobileEmptyState } from "../mobileUI";
import { useIsMobile } from "../hooks";
import { lireToutParTranches } from "./lectureParTranches";
import { chargerCycleVie } from "./cycleVieDonnees.js";
import { etatsCycleVie, nomEtape } from "./cycleVie.js";
import { ordonnerSelonBranches, brancheDe } from "./avenants.js";
import { NomEnBranche } from "./BrancheAvenant.jsx";
import { trouverPhasage } from "./factureAEmettre";
import { urlDocumentChantier } from "./storageChantier.js";
import { photosDesRapports, photosCycleVie, galerieOperation, SOURCES_PHOTO } from "./photosOperation.js";
import { Camera, ExternalLink, ChevronLeft, ChevronRight, X, AlertTriangle, HardHat } from "lucide-react";

const PAQUET = 24;

const libelleJour = (cle) => {
  if (cle === "batiment") return "Photo du bâtiment";
  if (cle === "sans-date") return "Date inconnue";
  const [a, m, j] = cle.split("-");
  const d = new Date(Number(a), Number(m) - 1, Number(j));
  return d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};
const dateCourte = (iso) => {
  if (!iso) return "";
  const [a, m, j] = iso.split("-");
  return `${j}/${m}/${a}`;
};

async function chargerPhotos(ids, tousPhasages, chantiersOp) {
  const [rap, cv] = await Promise.all([
    lireToutParTranches((a, b) => supabase.from("rapports")
      .select("id, ouvrier, chantier_id, date_rapport, taches, photos_chantier")
      .in("chantier_id", ids).order("id").range(a, b)),
    chargerCycleVie(ids),
  ]);
  const erreurs = [];
  if (rap.error) erreurs.push(`photos des équipes : ${rap.error.message || rap.error}`);
  if (cv.erreur) erreurs.push(`preuves du cycle de vie : ${cv.erreur}`);
  const parChantier = {};
  for (const c of chantiersOp) {
    const ph = trouverPhasage(tousPhasages || [], c);
    const meta = ph?.plan_travaux?.meta || {};
    const { etats, nonReprises } = etatsCycleVie({ meta, lignes: (cv.lignes || []).filter((l) => l.chantier_id === c.id) });
    parChantier[c.id] = {
      batiment: ph?.photo_batiment || null,
      equipe: photosDesRapports((rap.data || []).filter((r) => r.chantier_id === c.id)),
      cycleVie: photosCycleVie({ etats, nonReprises, nomEtape }),
    };
  }
  // Preuves du cycle de vie : bucket privé → URL signée (comme la fiche).
  const aSigner = Object.values(parChantier).flatMap((p) => p.cycleVie);
  await Promise.all(aSigner.map(async (p) => { p.url = await urlDocumentChantier(p.path, 3600); }));
  const nonSignees = aSigner.filter((p) => !p.url).length;
  if (nonSignees) erreurs.push(`${nonSignees} preuve(s) du cycle de vie illisible(s)`);
  for (const p of Object.values(parChantier)) p.cycleVie = p.cycleVie.filter((x) => x.url);
  return { parChantier, erreur: erreurs.length ? erreurs.join(" ; ") : null };
}

function Vignette({ photo, onClick, border }) {
  const src = photoTransform(photo.url, { width: 256, height: 256 });
  return (
    <button type="button" onClick={onClick} title={[photo.legende, photo.ouvrier].filter(Boolean).join(" · ")}
      style={{ position: "relative", aspectRatio: "1/1", borderRadius: RADIUS.lg, overflow: "hidden", border: `1px solid ${border}`, cursor: "pointer", background: "#0a0c10", padding: 0 }}>
      {src ? (
        <img src={src} alt={photo.legende || ""} loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}/>
      ) : (
        <span style={{ color: "#fff", fontSize: FONT.xs.size }}>Document</span>
      )}
      {(photo.ouvrier || photo.legende) && (
        <span style={{ position: "absolute", bottom: 0, left: 0, right: 0, background: "linear-gradient(transparent, rgba(0,0,0,0.78))", padding: "14px 6px 5px", color: "#fff", fontSize: FONT.xs.size, fontWeight: 700, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {photo.ouvrier || photo.legende}
        </span>
      )}
    </button>
  );
}

// ficheChantier : galerie d'UN chantier, sur l'onglet Photo de sa fiche
// (tâche 8) — mêmes sources, même tri par jour, même agrandissement ; seuls
// les libellés changent (pas de nom de logement à répéter).
// branches (projet avenants, tâche 3, page Opération seulement) : les
// logements s'affichent « chantier initial puis ses avenants », un avenant
// porte sa mention. Ordre d'affichage seulement.
export default function PhotosOperation({ T, acc, chantiersOp = [], tousPhasages = [], phasagesCharges = false, onOpenChantier = null, ficheChantier = false, branches = null }) {
  const border = T.border, text = T.text, textMuted = T.textMuted;
  const ids = chantiersOp.map((c) => c.id).join("|");
  const [etat, setEtat] = useState({ cle: "", parChantier: null, erreur: null });
  const [visibles, setVisibles] = useState({}); // { chantierId: nombre affiché }
  const [lightbox, setLightbox] = useState(null); // { photos, idx, nom }
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!ids || !phasagesCharges) return undefined;
    let actif = true;
    chargerPhotos(ids.split("|"), tousPhasages, chantiersOp).then((r) => {
      if (actif) setEtat({ cle: ids, parChantier: r.parChantier, erreur: r.erreur });
    }, (e) => {
      if (actif) setEtat({ cle: ids, parChantier: null, erreur: e?.message || String(e) });
    });
    return () => { actif = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, phasagesCharges]);

  const pret = etat.cle === ids && (etat.parChantier || etat.erreur);
  const galerie = useMemo(() => (etat.parChantier ? galerieOperation({ chantiersOp, parChantier: etat.parChantier }) : null),
    [etat.parChantier, chantiersOp]);

  // Navigation clavier dans l'agrandissement.
  useEffect(() => {
    if (!lightbox) return undefined;
    const touche = (e) => {
      if (e.key === "Escape") setLightbox(null);
      if (e.key === "ArrowRight") setLightbox((l) => ({ ...l, idx: (l.idx + 1) % l.photos.length }));
      if (e.key === "ArrowLeft") setLightbox((l) => ({ ...l, idx: (l.idx - 1 + l.photos.length) % l.photos.length }));
    };
    document.addEventListener("keydown", touche);
    return () => document.removeEventListener("keydown", touche);
  }, [lightbox]);

  const carte = { background: T.surface, border: `1px solid ${border}`, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 16px", marginBottom: 16 };
  const titre = (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: textMuted, marginBottom: 8 }}>
      <Icon as={Camera} size={13}/> {ficheChantier ? "Photos du chantier" : "Photos des logements"}{galerie && galerie.total > 0 ? ` · ${galerie.total}` : ""}
    </div>
  );

  if (!pret) return <div style={carte}>{titre}<div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement des photos…</div></div>;

  const photoCourante = lightbox ? lightbox.photos[lightbox.idx] : null;
  const btnNav = { display: "inline-flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.2)", color: "#fff", borderRadius: RADIUS.md, padding: "8px 12px", cursor: "pointer", fontFamily: "inherit",
    // Téléphone (12/12/2026) : boutons de l'agrandissement assez grands pour le doigt.
    ...(isMobile ? { minWidth: 48, minHeight: 48 } : null) };

  return (
    <>
      <div style={carte}>
        {titre}
        {etat.erreur && (
          <div style={{ display: "flex", gap: 8, padding: "9px 12px", marginBottom: 12, borderRadius: RADIUS.md, background: "rgba(225,90,90,0.12)", border: "1px solid rgba(225,90,90,0.4)", fontSize: FONT.xs.size + 1, color: "#e15a5a", fontWeight: 600 }}>
            <Icon as={AlertTriangle} size={13} style={{ flexShrink: 0, marginTop: 1 }}/>
            Lecture des photos incomplète : {etat.erreur}. Des photos peuvent manquer ci-dessous.
          </div>
        )}
        {galerie && galerie.total === 0 && !etat.erreur && (
          /* État vide du kit partagé (tâche 10 du projet de refonte). */
          <MobileEmptyState T={T} icon={Camera}
            title={ficheChantier ? "Aucune photo pour ce chantier" : "Aucune photo pour les logements de cette opération"}
            hint={ficheChantier
              ? "La photo du bâtiment s'ajoute dans le Tableau de bord ; les photos jointes par les ouvriers à leur compte rendu apparaîtront ici."
              : "La photo du bâtiment s'ajoute sur la fiche chantier ; les photos des équipes arrivent avec leurs comptes rendus."}/>
        )}
        {galerie && galerie.total > 0 && (
          <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, lineHeight: 1.5 }}>
            {ficheChantier
              ? `Photo du bâtiment, photos des équipes et preuves en image du cycle de vie, du jour le plus récent au plus ancien. ${isMobile ? "Toucher" : "Cliquer sur"} une photo pour l'agrandir.`
              : `Les photos des fiches chantier, en lecture seule. ${isMobile ? "Toucher" : "Cliquer sur"} une photo pour l'agrandir.`}
          </div>
        )}
      </div>

      {galerie && (branches ? ordonnerSelonBranches(galerie.logements, branches) : galerie.logements).filter((l) => l.total > 0 || galerie.total > 0).map((l) => {
        const toutes = l.jours.flatMap((j) => j.photos);
        const nbVisibles = visibles[l.id] || PAQUET;
        let restant = nbVisibles;
        let index = 0;
        return (
          <div key={l.id} style={carte}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              {!ficheChantier && <div style={{ fontSize: FONT.base.size, fontWeight: 800, color: text, flex: 1, minWidth: 160 }}>{branches ? <NomEnBranche branche={brancheDe(branches, l.id)} T={T}><span>{l.nom}</span></NomEnBranche> : l.nom}</div>}
              <div style={{ fontSize: FONT.xs.size + 1, color: textMuted }}>
                {l.total === 0 ? "aucune photo" : [
                  l.compte.batiment ? SOURCES_PHOTO.batiment.toLowerCase() : null,
                  l.compte.equipe ? `${l.compte.equipe} photo${l.compte.equipe > 1 ? "s" : ""} des équipes` : null,
                  l.compte.cycle_vie ? `${l.compte.cycle_vie} preuve${l.compte.cycle_vie > 1 ? "s" : ""} du cycle de vie` : null,
                ].filter(Boolean).join(" · ")}
              </div>
              {onOpenChantier && (
                <button type="button" onClick={() => onOpenChantier(l.id, "photo")} title="Ouvrir la fiche chantier sur son onglet Photo"
                  style={{ background: "transparent", border: "none", padding: 0, color: acc.accent, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, textDecoration: "underline", display: "inline-flex", alignItems: "center", gap: 4, ...(isMobile ? { minHeight: 40 } : null) }}>
                  Voir la fiche <Icon as={ExternalLink} size={11}/>
                </button>
              )}
            </div>
            {l.total === 0 ? (
              <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Aucune photo pour ce logement.</div>
            ) : (
              <>
                {l.jours.map((j) => {
                  if (restant <= 0) { index += j.photos.length; return null; }
                  const affichees = j.photos.slice(0, restant);
                  restant -= affichees.length;
                  const debut = index;
                  index += j.photos.length;
                  return (
                    <div key={j.date} style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: textMuted, margin: "6px 0", textTransform: j.date === "batiment" || j.date === "sans-date" ? "none" : "capitalize" }}>
                        {libelleJour(j.date)} <span style={{ fontWeight: 500 }}>· {j.photos.length}</span>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(110px,1fr))", gap: 8 }}>
                        {affichees.map((p, i) => (
                          <Vignette key={`${p.url}-${i}`} photo={p} border={border}
                            onClick={() => setLightbox({ photos: toutes, idx: debut + i, nom: l.nom })}/>
                        ))}
                      </div>
                    </div>
                  );
                })}
                {toutes.length > nbVisibles && (
                  <button type="button" onClick={() => setVisibles((v) => ({ ...v, [l.id]: nbVisibles + PAQUET * 2 }))}
                    style={{ marginTop: 4, padding: "8px 14px", borderRadius: RADIUS.md, border: `1px solid ${border}`, background: T.surface, color: text, fontWeight: 700, fontSize: FONT.sm.size, cursor: "pointer", fontFamily: "inherit" }}>
                    Afficher plus de photos ({toutes.length - nbVisibles} restantes)
                  </button>
                )}
              </>
            )}
          </div>
        );
      })}

      {photoCourante && (
        <div onClick={() => setLightbox(null)} role="dialog" aria-label={`Photo de ${lightbox.nom}`}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.92)", zIndex: 1200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, flexDirection: "column", gap: 14 }}>
          <img src={photoTransform(photoCourante.url, { width: 1920, height: 1920, resize: "contain", quality: 80 }) || photoCourante.url} alt=""
            style={{ maxWidth: "100%", maxHeight: "calc(100vh - 150px)", objectFit: "contain", borderRadius: RADIUS.md }}
            onClick={(e) => e.stopPropagation()}/>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", justifyContent: "center" }} onClick={(e) => e.stopPropagation()}>
            {lightbox.photos.length > 1 && (
              <>
                <button type="button" style={btnNav} aria-label="Photo précédente" onClick={() => setLightbox((x) => ({ ...x, idx: (x.idx - 1 + x.photos.length) % x.photos.length }))}><Icon as={ChevronLeft} size={16}/></button>
                <span style={{ color: "#fff", fontSize: FONT.sm.size, fontWeight: 600 }}>{lightbox.idx + 1} / {lightbox.photos.length}</span>
                <button type="button" style={btnNav} aria-label="Photo suivante" onClick={() => setLightbox((x) => ({ ...x, idx: (x.idx + 1) % x.photos.length }))}><Icon as={ChevronRight} size={16}/></button>
              </>
            )}
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "rgba(255,255,255,0.85)", fontSize: FONT.xs.size + 1 }}>
              {photoCourante.ouvrier && <><Icon as={HardHat} size={11}/>{photoCourante.ouvrier} ·</>}
              {lightbox.nom}{photoCourante.date ? ` · ${dateCourte(photoCourante.date)}` : ""}{photoCourante.legende ? ` · ${photoCourante.legende}` : ""}
            </span>
            <a href={photoCourante.url} target="_blank" rel="noopener noreferrer"
              style={{ display: "inline-flex", alignItems: "center", gap: 5, background: acc.accent, color: acc.onAccent, borderRadius: RADIUS.md, padding: "7px 12px", fontSize: FONT.sm.size, fontWeight: 700, textDecoration: "none", ...(isMobile ? { minHeight: 48, boxSizing: "border-box" } : null) }}>
              <Icon as={ExternalLink} size={12}/> Ouvrir
            </a>
            <button type="button" style={btnNav} aria-label="Fermer" onClick={() => setLightbox(null)}><Icon as={X} size={16}/></button>
          </div>
        </div>
      )}
    </>
  );
}
