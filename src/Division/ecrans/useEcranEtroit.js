// Profero Plan — écran étroit (téléphone, ≤ 600 px) : même média-requête que la
// feuille de style de telephone.mjs. matchMedia ne prévient qu'au passage du
// seuil (rotation, fenêtre redimensionnée), pas à chaque pixel.
import { useEffect, useState } from "react";
import { REQUETE_ECRAN_ETROIT } from "./telephone.js";

const lire = () => typeof window !== "undefined" && !!window.matchMedia?.(REQUETE_ECRAN_ETROIT).matches;

export function useEcranEtroit() {
  const [etroit, setEtroit] = useState(lire);
  useEffect(() => {
    const mq = typeof window !== "undefined" ? window.matchMedia?.(REQUETE_ECRAN_ETROIT) : null;
    if (!mq) return undefined;
    const maj = (e) => setEtroit(e.matches);
    mq.addEventListener("change", maj);
    setEtroit(mq.matches);
    return () => mq.removeEventListener("change", maj);
  }, []);
  return etroit;
}
