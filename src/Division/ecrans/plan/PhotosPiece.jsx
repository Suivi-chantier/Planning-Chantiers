// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — photos d'une pièce, lues dans le PDF iMapper (projet
// plan-decoupe-premiers-retours, tâche 2). En haut de la colonne de droite,
// sous la fiche de la pièce choisie (sur téléphone : sous le plan, avec la
// fiche) : vignettes dans l'ordre 1 à 10 du PDF ; un clic agrandit la photo,
// avec « Précédente » / « Suivante » (flèches du clavier, Échap pour fermer).
// Les photos montrent l'intérieur d'un logement : stockage privé, URL signées
// temporaires (pdfImapperDonnees.urlPhotoPdf), jamais enregistrées.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, X, Image as IconeImage } from "lucide-react";
import { Icon } from "../../../ui";
import { urlPhotoPdf } from "../../donnees/pdfImapperDonnees.js";
import { VOILE_MODALE } from "../couleursPlan.js";

function Visionneuse({ T, s, photos, urls, index, onIndex, onFermer, titre }) {
  const n = photos.length;
  useEffect(() => {
    const touche = (e) => {
      if (e.key === "Escape") onFermer();
      else if (e.key === "ArrowLeft") onIndex((index - 1 + n) % n);
      else if (e.key === "ArrowRight") onIndex((index + 1) % n);
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [index, n, onIndex, onFermer]);
  const p = photos[index];
  return (
    <div role="dialog" aria-modal="true" aria-label={`${titre} — ${p.legende}`} data-plan-v2-visionneuse={p.num} onClick={onFermer}
      style={{ position: "fixed", inset: 0, background: VOILE_MODALE, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 8 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.surface, color: T.text, borderRadius: 12, padding: 8, maxWidth: "min(96vw, 720px)", width: "100%",
        display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ flex: 1, fontWeight: 700, fontSize: 14 }}>{titre} — {p.legende} <span style={{ color: T.textSub, fontWeight: 400 }}>({index + 1} / {n})</span></div>
          <button type="button" onClick={onFermer} style={s.boutonDiscret} aria-label="Fermer"><Icon as={X} size={14}/></button>
        </div>
        {urls[p.chemin]?.url ? <img src={urls[p.chemin].url} alt={`${titre}, ${p.legende}`} style={{ width: "100%", maxHeight: "72vh", objectFit: "contain", borderRadius: 8 }}/>
          : <div style={s.vide}>{urls[p.chemin]?.erreur ? `Photo illisible (${urls[p.chemin].erreur}).` : "Chargement de la photo…"}</div>}
        {n > 1 && (
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <button type="button" onClick={() => onIndex((index - 1 + n) % n)} style={s.bouton()} data-plan-v2-photo-precedente=""><Icon as={ChevronLeft} size={14}/> Précédente</button>
            <button type="button" onClick={() => onIndex((index + 1) % n)} style={s.bouton()} data-plan-v2-photo-suivante="">Suivante <Icon as={ChevronRight} size={14}/></button>
          </div>
        )}
      </div>
    </div>
  );
}

/** photos : [{ num, chemin, legende }] (pdfImapperPlan.photosPiecePdf) ; titre : nom de la pièce. */
export default function PhotosPiece({ T, s, titre, photos = [], vide = null }) {
  const [urls, setUrls] = useState({});
  const [ouverte, setOuverte] = useState(null);
  const cle = photos.map((p) => p.chemin).join("|");
  useEffect(() => {
    let actif = true;
    setUrls({});
    photos.forEach((p) => urlPhotoPdf(p.chemin).then((r) => { if (actif) setUrls((u) => ({ ...u, [p.chemin]: r })); }));
    return () => { actif = false; };
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!photos.length) return vide ? <div style={{ ...s.vide, marginTop: 8 }} data-plan-v2-photos-piece="0">{vide}</div> : null;
  return (
    <div data-plan-v2-photos-piece={photos.length} style={{ marginTop: 8 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: T.textSub, marginBottom: 4 }}><Icon as={IconeImage} size={12}/> Photos du PDF iMapper ({photos.length})</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(56px, 1fr))", gap: 4 }}>
        {photos.map((p, i) => (
          <button key={p.chemin} type="button" onClick={() => setOuverte(i)} title={p.legende} aria-label={`Agrandir ${p.legende}`} data-plan-v2-vignette={p.num}
            style={{ position: "relative", padding: 0, border: `1px solid ${T.border}`, borderRadius: 8, overflow: "hidden", background: "transparent", cursor: "pointer", aspectRatio: "3 / 4" }}>
            {urls[p.chemin]?.url ? <img src={urls[p.chemin].url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}/> : null}
            <span style={{ position: "absolute", left: 2, top: 2, fontSize: 12, fontWeight: 700, padding: "0 4px", borderRadius: 8, background: T.surface, color: T.text }}>{p.num}</span>
          </button>
        ))}
      </div>
      {ouverte !== null && photos[ouverte] && (
        <Visionneuse T={T} s={s} photos={photos} urls={urls} index={ouverte} onIndex={setOuverte} onFermer={() => setOuverte(null)} titre={titre}/>
      )}
    </div>
  );
}
