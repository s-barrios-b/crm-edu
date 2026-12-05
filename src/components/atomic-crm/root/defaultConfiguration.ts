import type { ConfigurationContextValue } from "./ConfigurationContext";
// Import the logos as module assets so Vite resolves their URL relative to the
// JS chunk (import.meta.url), not the current route. A plain "./logos/..." path
// breaks on nested routes like /oauth/consent and under a deployment sub-path.
import darkModeLogo from "./logos/logo_cuc_dark.svg";
import lightModeLogo from "./logos/logo_cuc_light.svg";

export const defaultDarkModeLogo = darkModeLogo;
export const defaultLightModeLogo = lightModeLogo;

export const defaultCurrency = "USD";

export const defaultTitle = "Universidad de la Costa";

export const defaultCompanySectors = [
  { value: "educacion-superior", label: "Educación Superior" },
  { value: "sector-publico", label: "Sector Público" },
  { value: "salud", label: "Salud" },
  { value: "ingenieria-tecnologia", label: "Ingeniería y Tecnología" },
  { value: "empresa-privada", label: "Empresa Privada" },
  { value: "investigacion", label: "Investigación y Desarrollo" },
  { value: "finanzas", label: "Finanzas y Economía" },
  { value: "derecho-humanidades", label: "Derecho y Ciencias Sociales" },
  { value: "otro", label: "Otro" },
];

export const defaultDealStages = [
  { value: "interesado", label: "Interesado" },
  { value: "contactado", label: "Contactado" },
  { value: "entrevista", label: "Entrevista / Cita" },
  { value: "postulado", label: "Postulado / Documentación" },
  { value: "inscrito", label: "Inscrito / Admitido" },
  { value: "matriculado", label: "Matriculado" },
  { value: "perdido", label: "Perdido / No interesado" },
];

export const defaultDealPipelineStatuses = ["matriculado"];

export const defaultDealCategories = [
  { value: "maestria", label: "Maestría" },
  { value: "doctorado", label: "Doctorado" },
  { value: "especializacion", label: "Especialización" },
  { value: "educacion-continua", label: "Educación Continua" },
  { value: "otro", label: "Otro" },
];

export const defaultNoteStatuses = [
  { value: "cold", label: "Frío", color: "#A5A5A5" },
  { value: "warm", label: "Tibio", color: "#C9A227" },
  { value: "hot", label: "Caliente", color: "#A3161A" },
  { value: "in-contract", label: "En contrato", color: "#078930" },
];

export const defaultTaskTypes = [
  { value: "none", label: "Ninguno" },
  { value: "email", label: "Correo" },
  { value: "demo", label: "Demo" },
  { value: "lunch", label: "Almuerzo" },
  { value: "meeting", label: "Reunión" },
  { value: "follow-up", label: "Seguimiento" },
  { value: "thank-you", label: "Agradecimiento" },
  { value: "ship", label: "Envío" },
  { value: "call", label: "Llamada" },
];

export const defaultConfiguration: ConfigurationContextValue = {
  companySectors: defaultCompanySectors,
  currency: defaultCurrency,
  dealCategories: defaultDealCategories,
  dealPipelineStatuses: defaultDealPipelineStatuses,
  dealStages: defaultDealStages,
  noteStatuses: defaultNoteStatuses,
  taskTypes: defaultTaskTypes,
  title: defaultTitle,
  darkModeLogo: defaultDarkModeLogo,
  lightModeLogo: defaultLightModeLogo,
};
