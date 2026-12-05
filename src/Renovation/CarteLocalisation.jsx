// CarteLocalisation — vue carte + Street View d'une adresse, partagée par la
// fiche chantier (section « Localisation ») et le Tableau de bord de la page
// Opération (projet refonte-page-operation-fiche-chantier, tâche 3).
//
// Deux façons de désigner le lieu :
//   • lat / lon (adresse géocodée de la fiche chantier) : rendu identique à
//     l'ancien bloc de la fiche, mêmes liens ;
//   • adresse en texte seul (adresse de l'opération, jamais géocodée) : la
//     carte et l'itinéraire cherchent l'adresse ; Street View demande des
//     coordonnées, on propose donc d'ouvrir l'adresse dans Google Maps.
import React from "react";
import { FONT, RADIUS } from "../constants";
import { Icon } from "../ui";
import { MapPin, ExternalLink } from "lucide-react";

export default function CarteLocalisation({ T, acc, lat = null, lon = null, adresse = "" }) {
  const textMuted = T?.textMuted || "#5b6a8a";
  const estNombre = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
  const aCoords = estNombre(lat) && estNombre(lon);
  const adresseTexte = String(adresse || "").trim();
  if (!aCoords && !adresseTexte) return null;
  const cible = aCoords ? `${lat},${lon}` : encodeURIComponent(adresseTexte);

  // Si une clé Google Maps Embed est fournie via VITE_GOOGLE_MAPS_KEY,
  // on utilise l'API officielle qui permet d'afficher Street View
  // directement en iframe. Sinon, fallback sur la carte basique
  // (sans clé) + bouton qui ouvre Street View dans un nouvel onglet.
  const gMapsKey = import.meta.env.VITE_GOOGLE_MAPS_KEY;
  const mapSrc = gMapsKey
    ? `https://www.google.com/maps/embed/v1/place?key=${gMapsKey}&q=${cible}&zoom=17`
    : `https://www.google.com/maps?q=${cible}&z=17&output=embed`;
  const svSrc = gMapsKey && aCoords
    ? `https://www.google.com/maps/embed/v1/streetview?key=${gMapsKey}&location=${cible}&heading=0&pitch=0&fov=90`
    : null;
  const lienPano = aCoords
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${cible}`
    : `https://www.google.com/maps/search/?api=1&query=${cible}`;
  const titreCol = { fontSize: FONT.xs.size + 1, fontWeight: 700, color: textMuted, letterSpacing: .8, textTransform: "uppercase" };
  const lienCol = {
    display: "inline-flex", alignItems: "center", gap: 4,
    fontSize: FONT.xs.size, color: acc.accent, textDecoration: "none",
    fontWeight: 700,
  };

  return (
    <div style={{
      display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10,
      marginTop: 14,
    }} className="ch-map-grid carte-loc-grid">
      <style>{"@media(max-width:768px) { .carte-loc-grid { grid-template-columns: 1fr !important; } }"}</style>
      <div>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom: 6 }}>
          <span style={titreCol}>Vue carte</span>
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${cible}`}
             target="_blank" rel="noopener noreferrer" style={lienCol}>
            <Icon as={ExternalLink} size={11}/>
            Itinéraire
          </a>
        </div>
        <iframe
          title="Carte du chantier"
          src={mapSrc}
          style={{ width: "100%", height: 280, border: 0, borderRadius: RADIUS.lg, display: "block" }}
          loading="lazy"
          allowFullScreen
        />
      </div>
      <div>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom: 6 }}>
          <span style={titreCol}>Street View</span>
          <a href={lienPano} target="_blank" rel="noopener noreferrer" style={lienCol}>
            <Icon as={ExternalLink} size={11}/>
            Plein écran
          </a>
        </div>
        {svSrc ? (
          <iframe
            title="Street View"
            src={svSrc}
            style={{ width: "100%", height: 280, border: 0, borderRadius: RADIUS.lg, display: "block" }}
            loading="lazy"
            allowFullScreen
          />
        ) : (
          <a href={lienPano}
             target="_blank" rel="noopener noreferrer"
             style={{
               display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12,
               width: "100%", height: 280,
               borderRadius: RADIUS.lg,
               background: `linear-gradient(135deg, ${acc.bg10}, ${acc.bg20})`,
               border: `1px dashed ${acc.border}`,
               color: acc.accent,
               textDecoration: "none",
               cursor: "pointer", transition: "transform .15s, border-color .15s",
             }}
             onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.borderColor = acc.accent; }}
             onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = acc.border; }}>
            <div style={{
              width: 48, height: 48, borderRadius: "50%",
              background: acc.bg20, color: acc.accent,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <Icon as={MapPin} size={24}/>
            </div>
            <div style={{ fontSize: FONT.sm.size + 1, fontWeight: 700, textAlign: "center", maxWidth: 260, lineHeight: 1.4 }}>
              {aCoords
                ? "Configurez VITE_GOOGLE_MAPS_KEY pour afficher Street View intégré"
                : "Street View demande une adresse localisée sur la carte"}
            </div>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: FONT.xs.size, fontWeight: 700, color: textMuted }}>
              <Icon as={ExternalLink} size={11}/>
              {aCoords ? "Cliquer pour ouvrir Street View dans Google Maps" : "Cliquer pour ouvrir l'adresse dans Google Maps"}
            </span>
          </a>
        )}
      </div>
    </div>
  );
}
