// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — outil « Mesure » du plan (repris de Profero Plan :
// deux clics, accrochage aux sommets des éléments affichés à 10 px près,
// Échap pour effacer). Règles pures : src/Division/niveaux/mesure.mjs.
// La dernière mesure terminée est remontée (onMesure) : elle sert de cote de
// contrôle à la validation de la géométrie.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useState } from "react";
import { TOLERANCE_ACCROCHAGE_PX, accrocher, cliquerMesure, sommetsAccrochables } from "../../niveaux/niveaux.js";
import { calqueDe, versMonde } from "./affichagePlan.js";

export function useMesure({ actif, objets, vue, onMesure }) {
  const [brouillon, setBrouillon] = useState([]);
  const [mesure, setMesure] = useState(null);
  const [curseur, setCurseur] = useState(null);
  const sommets = useMemo(() => (actif
    ? sommetsAccrochables(objets.filter((o) => !["releve", "stations"].includes(calqueDe(o))).map((o) => o.geometry))
    : []), [actif, objets]);
  const effacer = () => { setBrouillon([]); setMesure(null); setCurseur(null); };
  useEffect(() => { effacer(); }, [actif]);
  useEffect(() => {
    if (!actif) return undefined;
    const touche = (e) => { if (e.key === "Escape") { setBrouillon([]); setMesure(null); } };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [actif]);
  const accroche = (ecran) => accrocher(versMonde(vue, ecran), sommets, TOLERANCE_ACCROCHAGE_PX / vue.echelle, null);
  return {
    brouillon, mesure, curseur, effacer,
    survoler: (ecran) => { if (actif) setCurseur(accroche(ecran)); },
    cliquer: (ecran) => {
      const r = cliquerMesure(brouillon, accroche(ecran).point);
      setBrouillon(r.brouillon);
      setMesure(r.mesure);
      if (r.mesure) onMesure?.(r.mesure);
    },
  };
}
