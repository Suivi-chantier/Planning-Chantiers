// src/Invest/googleDrive.js — accès Google Drive commun à Profero Invest.
// Extrait tel quel de `_shared.jsx` (configuration, portée en lecture seule,
// chargement des scripts Google, Google Picker) pour être réutilisé par les
// photos d'une opportunité (tâche 3b du projet « Opportunités — réseaux
// sociaux »). Le comportement des documents du bien (liens Drive) est inchangé.
//
// Variables d'environnement : VITE_GOOGLE_DRIVE_API_KEY et
// VITE_GOOGLE_DRIVE_CLIENT_ID (obligatoires), VITE_GOOGLE_DRIVE_APP_ID
// (facultative). Portée demandée : `drive.readonly` uniquement.

export const GOOGLE_DRIVE_API_KEY = (
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_GOOGLE_DRIVE_API_KEY)
  || (typeof process !== "undefined" && process.env && process.env.REACT_APP_GOOGLE_DRIVE_API_KEY)
  || ""
);
export const GOOGLE_DRIVE_CLIENT_ID = (
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID)
  || (typeof process !== "undefined" && process.env && process.env.REACT_APP_GOOGLE_DRIVE_CLIENT_ID)
  || ""
);
export const GOOGLE_DRIVE_APP_ID = (
  (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_GOOGLE_DRIVE_APP_ID)
  || (typeof process !== "undefined" && process.env && process.env.REACT_APP_GOOGLE_DRIVE_APP_ID)
  || ""
);
export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";

export function getGoogleDriveConfig() {
  return {
    apiKey: (GOOGLE_DRIVE_API_KEY || "").trim(),
    clientId: (GOOGLE_DRIVE_CLIENT_ID || "").trim(),
    appId: (GOOGLE_DRIVE_APP_ID || "").trim(),
  };
}

export const GOOGLE_DRIVE_SCRIPT_PROMISES = {};
let GOOGLE_DRIVE_LIBRARIES_PROMISE = null;

export function loadExternalScriptOnce(src, id, isReady) {
  if (typeof window === "undefined") return Promise.reject(new Error("Navigateur indisponible"));
  if (typeof isReady === "function" && isReady()) return Promise.resolve();
  const key = id || src;
  if (GOOGLE_DRIVE_SCRIPT_PROMISES[key]) return GOOGLE_DRIVE_SCRIPT_PROMISES[key];

  GOOGLE_DRIVE_SCRIPT_PROMISES[key] = new Promise((resolve, reject) => {
    const existing = (id && document.getElementById(id)) || [...document.scripts].find(s => s.src === src);
    const finish = () => {
      const start = Date.now();
      const check = () => {
        if (!isReady || isReady()) return resolve();
        if (Date.now() - start > 10000) return reject(new Error(`Chargement Google incomplet : ${src}`));
        window.setTimeout(check, 80);
      };
      check();
    };

    if (existing) {
      existing.addEventListener?.("load", finish, { once:true });
      existing.addEventListener?.("error", () => reject(new Error(`Impossible de charger ${src}`)), { once:true });
      finish();
      return;
    }

    const script = document.createElement("script");
    if (id) script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = finish;
    script.onerror = () => reject(new Error(`Impossible de charger ${src}`));
    document.head.appendChild(script);
  }).catch((e) => {
    delete GOOGLE_DRIVE_SCRIPT_PROMISES[key];
    throw e;
  });

  return GOOGLE_DRIVE_SCRIPT_PROMISES[key];
}

export async function ensureGoogleDriveLibrariesLoaded() {
  if (typeof window !== "undefined" && window.google?.accounts?.oauth2 && window.google?.picker) return;
  if (GOOGLE_DRIVE_LIBRARIES_PROMISE) return GOOGLE_DRIVE_LIBRARIES_PROMISE;

  GOOGLE_DRIVE_LIBRARIES_PROMISE = (async () => {
    await loadExternalScriptOnce(
      "https://accounts.google.com/gsi/client",
      "google-gsi-client",
      () => !!window.google?.accounts?.oauth2
    );
    await loadExternalScriptOnce(
      "https://apis.google.com/js/api.js",
      "google-api-js",
      () => !!window.gapi
    );
    if (!window.gapi) throw new Error("Google API indisponible");
    if (!window.google?.picker) {
      await new Promise((resolve, reject) => {
        let done = false;
        const finish = () => { if (!done) { done = true; window.clearTimeout(timer); resolve(); } };
        const fail = (msg) => { if (!done) { done = true; window.clearTimeout(timer); reject(new Error(msg)); } };
        const timer = window.setTimeout(() => fail("Google Picker ne répond pas. Rechargez la page puis réessayez."), 12000);
        window.gapi.load("picker", {
          callback: finish,
          onerror: () => fail("Google Picker indisponible"),
          ontimeout: () => fail("Google Picker indisponible"),
          timeout: 12000,
        });
      });
    }
  })().catch((e) => {
    GOOGLE_DRIVE_LIBRARIES_PROMISE = null;
    throw e;
  });

  return GOOGLE_DRIVE_LIBRARIES_PROMISE;
}

export const MESSAGE_DRIVE_NON_CONFIGURE = "Configuration Google Drive incomplète : ajoutez VITE_GOOGLE_DRIVE_API_KEY et VITE_GOOGLE_DRIVE_CLIENT_ID.";

/** Google Drive est-il configuré (clé d'API et identifiant client présents) ? */
export const driveConfigure = (cfg = getGoogleDriveConfig()) => !!cfg.apiKey && !!cfg.clientId;

/**
 * Explication à afficher si Drive ne peut pas encore être ouvert, sinon null
 * (mêmes messages que les liens Drive des documents du bien).
 */
export function explicationDriveNonPret({ configure, pret }) {
  if (!configure) return MESSAGE_DRIVE_NON_CONFIGURE;
  if (!pret) return "Google Drive est encore en préparation. Attendez 2 secondes puis réessayez.";
  if (typeof window === "undefined" || !window.google?.accounts?.oauth2 || !window.google?.picker) {
    return "Les librairies Google Drive ne sont pas prêtes. Rechargez la page puis réessayez.";
  }
  return null;
}

/**
 * Demande un jeton OAuth (portée `drive.readonly`) par la fenêtre Google.
 * `consentement` : true au premier appel (écran de consentement), false ensuite.
 */
export function demanderJetonGoogle({ clientId, consentement = true }) {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) {
      reject(new Error("Google Identity Services n'est pas disponible."));
      return;
    }

    let finished = false;
    const timer = window.setTimeout(() => {
      if (finished) return;
      finished = true;
      reject(new Error("Aucune réponse de Google. Autorisez les pop-ups pour planning-chantiers.vercel.app et vérifiez que votre email est dans les utilisateurs de test OAuth."));
    }, 9000);

    const finish = (fn, value) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      fn(value);
    };

    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_DRIVE_SCOPE,
      callback: (tokenResponse) => {
        if (tokenResponse?.error) {
          finish(reject, new Error(tokenResponse.error_description || tokenResponse.error));
          return;
        }
        if (!tokenResponse?.access_token) {
          finish(reject, new Error("Google n'a pas renvoyé de jeton d'accès. Vérifiez les utilisateurs de test OAuth et les pop-ups."));
          return;
        }
        finish(resolve, tokenResponse.access_token);
      },
      error_callback: (error) => {
        const type = error?.type || error?.message || "popup_closed_or_failed";
        finish(reject, new Error(type === "popup_failed_to_open" ? "La fenêtre Google a été bloquée par le navigateur. Autorisez les pop-ups pour ce site." : `Connexion Google interrompue : ${type}`));
      },
    });

    tokenClient.requestAccessToken({ prompt: consentement ? "consent" : "" });
  });
}

/** Types d'image proposés dans le sélecteur Google Drive pour les photos. */
export const MIME_IMAGES_DRIVE = "image/jpeg,image/png,image/webp";

/**
 * Ouvre Google Picker limité aux images (sélection multiple). `onChoisis(docs)`
 * reçoit les documents choisis ; `onAnnule()` est appelé à l'annulation.
 */
export function ouvrirPickerImages({ jeton, apiKey, appId, onChoisis, onAnnule }) {
  if (!window.google?.picker) throw new Error("Google Picker n'est pas disponible.");
  const view = new window.google.picker.DocsView(window.google.picker.ViewId.DOCS_IMAGES || window.google.picker.ViewId.DOCS)
    .setIncludeFolders(true)
    .setSelectFolderEnabled(false)
    .setMimeTypes(MIME_IMAGES_DRIVE);
  const builder = new window.google.picker.PickerBuilder()
    .addView(view)
    .enableFeature(window.google.picker.Feature.MULTISELECT_ENABLED)
    .setOAuthToken(jeton)
    .setDeveloperKey(apiKey)
    .setOrigin(window.location.origin)
    .setCallback((data) => {
      const action = data?.[window.google.picker.Response?.ACTION] || data?.action;
      const docs = data?.[window.google.picker.Response?.DOCUMENTS] || data?.docs || [];
      if (action === window.google.picker.Action.PICKED || action === "picked") onChoisis?.(docs);
      else if (action === window.google.picker.Action.CANCEL || action === "cancel") onAnnule?.();
    });
  if (appId) builder.setAppId(appId);
  builder.build().setVisible(true);
}

/** Adresse de téléchargement du contenu d'un fichier Drive (`alt=media`). */
export const urlContenuDrive = (id) =>
  `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(id))}?alt=media&supportsAllDrives=true`;

/** Télécharge le contenu d'un fichier Drive avec le jeton de l'utilisateur. Renvoie un Blob. */
export async function telechargerFichierDrive(id, jeton) {
  const res = await fetch(urlContenuDrive(id), { headers: { Authorization: `Bearer ${jeton}` } });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json?.error?.message || `Erreur Drive ${res.status}`);
  }
  return res.blob();
}
