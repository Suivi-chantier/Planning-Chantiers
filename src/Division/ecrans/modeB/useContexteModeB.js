// Écran mode B — contexte de calcul d'un niveau, lu en base une fois
// (lireContexteModeB) : réglages des gammes et des règles PRO, statut du
// niveau (même service que le mode A), relevé technique, base de calcul,
// versions du plan. `ctxPour(numero)` donne le contexte du moteur pour une
// version du plan (état relu au besoin, gardé en mémoire).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../supabase";
import { lireContexteModeB, lireEtatPlan } from "../../donnees/variantesDonnees.js";
import { statutNiveauGenerateur } from "../decoupes/decoupes.js";
import { baseEtude, niveauPourVersion, releveDuNiveau, versionsPlanDe } from "./modeB.js";

export function useContexteModeB({ etude, niveau, version }) {
  const [lu, setLu] = useState({ charge: false, erreur: null, d: null });
  const etats = useRef(new Map());
  const actif = useRef(true);
  useEffect(() => () => { actif.current = false; }, []);

  const charger = useCallback(async () => {
    setLu({ charge: false, erreur: null, d: null });
    etats.current = new Map([[version.version, version]]);
    const d = await lireContexteModeB(supabase, { etudeId: etude.id, niveau });
    if (actif.current) setLu({ charge: true, erreur: d.erreur, d: d.erreur ? null : d });
  }, [etude.id, niveau, version]);
  useEffect(() => { charger(); }, [charger]);

  const d = lu.d;
  const valeurs = useMemo(() => {
    if (!d) return null;
    const releve = { niveau, ficheNiveau: d.ficheNiveau, ficheBatiment: d.ficheBatiment, niveaux: d.niveaux };
    const baseDe = (n) => baseEtude({ ...releve, versionPlan: n, reglagesGammes: d.reglagesGammes, reglagesPro: d.reglagesPro });
    return {
      statut: statutNiveauGenerateur(version, d.validations), configGammes: d.reglagesGammes?.config || null, survey: releveDuNiveau(releve),
      reglagesPro: d.reglagesPro?.reglages || {}, baseDe, baseActuelle: baseDe(version.version), versionsPlan: versionsPlanDe(d.versions),
      ficheNiveau: d.ficheNiveau, ficheBatiment: d.ficheBatiment,
    };
  }, [d, niveau, version]);

  /** Contexte du moteur pour la version `numero` du plan → { ctx, erreur }. */
  const ctxPour = useCallback(async (numero) => {
    if (!valeurs) return { ctx: null, erreur: lu.erreur || "contexte du niveau non chargé" };
    let v = etats.current.get(numero);
    if (!v) {
      const r = await lireEtatPlan(supabase, niveau.id, numero);
      if (r.erreur) return { ctx: null, erreur: `plan (version ${numero}) illisible : ${r.erreur}` };
      v = r.version;
      etats.current.set(numero, v);
    }
    return { ctx: { plan: v.etat, level: niveauPourVersion(niveau, v), statut: valeurs.statut, configGammes: valeurs.configGammes, survey: valeurs.survey },
      etat: v.etat, erreur: null };
  }, [valeurs, lu.erreur, niveau]);

  return { charge: lu.charge, erreur: lu.erreur, ...(valeurs || {}), ctxPour, recharger: charger, versionCourante: version.version };
}
