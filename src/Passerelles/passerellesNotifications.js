// Façade front du module pur des notifications à une personne (Passerelles
// Invest ↔ Rénovation, lot 2), partagé avec l'Edge Function send-push et la
// tâche planifiée api/_cron/cron-passerelles-abandons.js.
export * from "../../supabase/functions/_partage/passerellesNotificationsV1.mjs";
