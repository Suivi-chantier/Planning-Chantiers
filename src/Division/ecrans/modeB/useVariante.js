// Écran mode B — actions sur la variante ouverte (useVariantActions de
// Profero Plan) : ouvrir, aperçu, valider une opération, annuler, rétablir,
// enregistrer, recharger, comparer avec le dernier relevé, actualiser.
// Calculs dans le Web Worker (lancerModeB) ; écritures par la couche donnees/
// (division_ajouter_revision pour une révision, pointeur avec verrou optimiste).
// Un refus est affiché avec sa raison et son code ; rien n'est écrit.
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../../supabase";
import { ajouterRevision } from "../../donnees/scenariosDonnees.js";
import { lireFicheVersion, lireVariante, modifierPointeurVariante } from "../../donnees/variantesDonnees.js";
import { annuler, ErreurRevision, retablir, sauvegarder } from "../../redecoupage/redecoupage.js";
import { champsPointeur, derniereRevision, ligneRevision, varianteDepuisLignes, vueVariante } from "./modeB.js";
import { lancerModeB } from "./lancerModeB.js";

const MSG_CONFLIT = "VERSION_CONFLICT";

export function useVariante({ etude, niveau, contexte, varianteId }) {
  const [variante, setVariante] = useState(null); // variante du moteur (révision courante complète)
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState(null); // { texte, code }
  const [apercu, setApercu] = useState(null); // { op, titre, resultat }
  const ref = useRef(null);
  ref.current = variante;
  const actif = useRef(true);
  useEffect(() => () => { actif.current = false; }, []);

  const lire = useCallback(async (id) => {
    const r = await lireVariante(supabase, id);
    if (!actif.current) return null;
    if (r.erreur) { setErreur({ texte: `Variante illisible : ${r.erreur}`, code: "LECTURE" }); return null; }
    const v = varianteDepuisLignes(r.ligne, r.revisions);
    setVariante(v);
    return v;
  }, []);
  const garde = useCallback(async (fn) => {
    setOccupe(true); setErreur(null);
    try { await fn(); } catch (e) { if (actif.current) setErreur({ texte: String(e?.message ?? e), code: "CLIENT" }); } finally { if (actif.current) setOccupe(false); }
  }, []);
  useEffect(() => { if (varianteId) garde(() => lire(varianteId)); }, [varianteId, lire, garde]);

  const ctxVariante = async (v) => {
    const c = await contexte.ctxPour(v.plan_version);
    if (c.erreur) throw new Error(c.erreur);
    return c.ctx;
  };
  const refus = (e) => setErreur({ texte: e.message, code: e.code });
  const ecrireRevision = async (v, nv) => {
    const r = await ajouterRevision(supabase, { varianteId: v.id, versionAttendue: v.version, revision: ligneRevision(derniereRevision(nv)) });
    if (r.erreur) { setErreur({ texte: r.erreur, code: r.conflit ? MSG_CONFLIT : "ENREGISTREMENT" }); return false; }
    return true;
  };

  /** Aperçu avant validation : rien n'est enregistré ; un refus est affiché avec sa raison. */
  const previsualiser = (op, titre) => garde(async () => {
    const v = ref.current;
    if (!v) return;
    const r = await lancerModeB("apercu", { ctx: await ctxVariante(v), variante: v, op });
    if (!actif.current) return;
    if (!r.ok) throw new Error(r.erreur);
    if (!r.resultat.ok) { refus(r.resultat.erreur); return; }
    setApercu({ op, titre, resultat: r.resultat.apercu });
  });
  const appliquer = (op) => garde(async () => {
    const v = ref.current;
    if (!v) return;
    const r = await lancerModeB("appliquer", { ctx: await ctxVariante(v), variante: v, op, base: contexte.baseDe(v.plan_version) });
    if (!actif.current) return;
    if (!r.ok) throw new Error(r.erreur);
    if (!r.resultat.ok) { refus(r.resultat.erreur); return; }
    if (await ecrireRevision(v, r.resultat.variante)) { setApercu(null); await lire(v.id); }
  });
  const deplacer = (calcul) => garde(async () => {
    const v = ref.current;
    if (!v) return;
    let nv;
    try { nv = calcul(v); } catch (e) { if (e instanceof ErreurRevision) { refus(e); return; } throw e; }
    const r = await modifierPointeurVariante(supabase, { varianteId: v.id, versionAttendue: v.version, champs: champsPointeur(v, nv) });
    if (r.erreur) { setErreur({ texte: r.erreur, code: r.conflit ? MSG_CONFLIT : "ENREGISTREMENT" }); return; }
    setApercu(null);
    await lire(v.id);
  });
  const defaire = () => deplacer((v) => annuler(v, v.version, contexte.versionsPlan));
  const refaire = () => deplacer((v) => retablir(v, v.version, contexte.versionsPlan));
  const enregistrer = (label) => deplacer((v) => sauvegarder(v, v.version, label || null));
  const recharger = () => garde(async () => { setApercu(null); if (ref.current) await lire(ref.current.id); });

  /** Arguments de la comparaison avec le dernier relevé (fiches lues aux deux versions). */
  const argsRebasage = async (v, resolutions) => {
    const cur = v.revisions.find((x) => x.revision === v.current_revision);
    const versionBase = cur?.basis?.plan_version ?? v.plan_version;
    const [a, n, ancien] = await Promise.all([contexte.ctxPour(versionBase), contexte.ctxPour(contexte.versionCourante), contexte.ctxPour(v.plan_version)]);
    const e = a.erreur || n.erreur || ancien.erreur;
    if (e) throw new Error(e);
    const fiches = [];
    for (const [scope, cle, cible, courante] of [["LEVEL", "level_sheet", niveau.id, contexte.ficheNiveau], ["BUILDING", "building_sheet", niveau.batiment_id, contexte.ficheBatiment]]) {
      for (const ver of new Set([cur?.basis?.survey?.[cle], courante?.version].filter((x) => x))) {
        const f = ver === courante?.version ? { ligne: courante, erreur: null } : await lireFicheVersion(supabase, { etudeId: etude.id, portee: scope, cibleId: cible, version: ver });
        if (f.erreur) throw new Error(`fiche du relevé illisible : ${f.erreur}`);
        if (f.ligne) fiches.push({ scope, version: ver, data: f.ligne.donnees || {}, alignment: f.ligne.rattachement ?? null });
      }
    }
    return { variante: v, ctxAncien: ancien.ctx, ctxNouveau: n.ctx, planAncien: a.etat, planNouveau: n.etat, baseActuelle: contexte.baseActuelle,
      fiches, reglagesPro: contexte.reglagesPro, resolutions };
  };
  /** Comparaison avec le dernier relevé → { plan } ou { erreur } ; rien n'est écrit. */
  const comparerReleve = async (resolutions) => {
    const v = ref.current;
    try {
      const r = await lancerModeB("apercu_rebasage", await argsRebasage(v, resolutions));
      if (!r.ok) return { erreur: r.erreur };
      return r.resultat.ok ? { plan: r.resultat.plan } : { erreur: `${r.resultat.erreur.message} [${r.resultat.erreur.code}]` };
    } catch (e) { return { erreur: String(e?.message ?? e) }; }
  };
  /** Actualisation confirmée : nouvelle révision (annulable), version de plan de la variante mise à jour. */
  const actualiser = async (token, resolutions) => {
    const v = ref.current;
    try {
      const r = await lancerModeB("rebaser", { ...(await argsRebasage(v, resolutions)), token, confirm: true });
      if (!r.ok) return { erreur: r.erreur };
      if (!r.resultat.ok) return { erreur: `${r.resultat.erreur.message} [${r.resultat.erreur.code}]` };
      const nv = r.resultat.variante;
      const a = await ajouterRevision(supabase, { varianteId: v.id, versionAttendue: v.version, revision: ligneRevision(derniereRevision(nv)) });
      if (a.erreur) return { erreur: a.erreur };
      const p = await modifierPointeurVariante(supabase, { varianteId: v.id, versionAttendue: v.version + 1, incrementer: false,
        champs: { version_plan: nv.plan_version, version_etat: nv.state_version } });
      await lire(v.id);
      return p.erreur ? { erreur: `Actualisation enregistrée, mais la version du plan de la variante n'a pas été mise à jour (${p.erreur}) : rechargez.` } : {};
    } catch (e) { return { erreur: String(e?.message ?? e) }; }
  };

  /** Verdicts des règles PRO sur la révision courante (lecture seule) → { evaluation } ou { erreur }. */
  const evaluerRegles = async () => {
    const v = ref.current;
    try {
      const r = await lancerModeB("regles_pro", { ctx: await ctxVariante(v), variante: v, reglagesPro: contexte.reglagesPro });
      if (!r.ok) return { erreur: r.erreur };
      return r.resultat.ok ? { evaluation: r.resultat.evaluation } : { erreur: `${r.resultat.erreur.message} [${r.resultat.erreur.code}]` };
    } catch (e) { return { erreur: String(e?.message ?? e) }; }
  };

  const vue = variante && contexte.baseActuelle ? vueVariante(variante, contexte.baseActuelle) : null;
  return { variante, vue, occupe, erreur, setErreur, apercu, setApercu, previsualiser, appliquer, annuler: defaire, retablir: refaire, enregistrer,
    recharger, comparerReleve, actualiser, evaluerRegles };
}
