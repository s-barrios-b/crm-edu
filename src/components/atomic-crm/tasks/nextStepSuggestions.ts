export interface NextStepSuggestion {
  stageKey: string;
  stageLabel: string;
  text: string;
  defaultType: string;
  hint: string;
  quickOptions: string[];
}

const DEFAULT_QUICK_OPTIONS = [
  "Realizar contacto",
  "Enviar información del programa",
  "Agendar entrevista",
  "Verificar documentos",
  "Seguimiento de matrícula",
];

const STAGE_SUGGESTIONS: Record<string, NextStepSuggestion> = {
  interesado: {
    stageKey: "interesado",
    stageLabel: "Interesado",
    text: "Realizar contacto",
    defaultType: "call",
    hint: "Primer acercamiento para brindar información del posgrado y resolver dudas.",
    quickOptions: [
      "Realizar contacto",
      "Enviar información del programa",
      "Contactar por WhatsApp",
      "Agendar asesoría",
    ],
  },
  contactado: {
    stageKey: "contactado",
    stageLabel: "Contactado",
    text: "Realizar seguimiento e invitar a inscripción",
    defaultType: "follow-up",
    hint: "Acompañar dudas de plan de estudios, becas o financiación para formalizar la inscripción.",
    quickOptions: [
      "Realizar seguimiento e invitar a inscripción",
      "Realizar contacto",
      "Enviar costos y financiación",
      "Agendar reunión de asesoría",
    ],
  },
  inscrito: {
    stageKey: "inscrito",
    stageLabel: "Inscrito",
    text: "Verificar documentos y agendar entrevista",
    defaultType: "meeting",
    hint: "Revisar el checklist documental y coordinar la entrevista de admisión.",
    quickOptions: [
      "Verificar documentos y agendar entrevista",
      "Solicitar documentos faltantes",
      "Confirmar fecha de entrevista",
      "Realizar contacto",
    ],
  },
  entrevista: {
    stageKey: "entrevista",
    stageLabel: "Entrevista",
    text: "Confirmar asistencia y registrar resultado de entrevista",
    defaultType: "meeting",
    hint: "Recordar la cita al aspirante y registrar el concepto final de admisión.",
    quickOptions: [
      "Confirmar asistencia y registrar resultado de entrevista",
      "Enviar recordatorio de entrevista",
      "Registrar concepto de admisión",
      "Realizar contacto",
    ],
  },
  admitido: {
    stageKey: "admitido",
    stageLabel: "Admitido",
    text: "Acompañar proceso de matrícula y pago",
    defaultType: "call",
    hint: "Confirmar descarga de volante de matrícula, crédito educativo o pronto pago.",
    quickOptions: [
      "Acompañar proceso de matrícula y pago",
      "Enviar instrucciones de matrícula",
      "Confirmar pago o financiación",
      "Realizar contacto",
    ],
  },
  matriculado: {
    stageKey: "matriculado",
    stageLabel: "Matriculado",
    text: "Enviar bienvenida e información de inducción",
    defaultType: "email",
    hint: "Compartir fecha de jornada de inducción, horarios e inicio de clases.",
    quickOptions: [
      "Enviar bienvenida e información de inducción",
      "Confirmar asistencia a inducción",
      "Realizar contacto",
    ],
  },
  perdido: {
    stageKey: "perdido",
    stageLabel: "No Interesado",
    text: "Re-contactar para próxima cohorte",
    defaultType: "follow-up",
    hint: "Retomar conversación al abrir inscripciones del siguiente periodo académico.",
    quickOptions: [
      "Re-contactar para próxima cohorte",
      "Realizar contacto",
      "Enviar oferta del próximo periodo",
    ],
  },
};

export function getNextStepSuggestion(
  stage?: string | null,
): NextStepSuggestion {
  const key = (stage ?? "").trim().toLowerCase();
  if (key && key in STAGE_SUGGESTIONS) {
    return STAGE_SUGGESTIONS[key];
  }
  return {
    stageKey: "interesado",
    stageLabel: "Sin proceso",
    text: "Realizar contacto",
    defaultType: "call",
    hint: "Primer acercamiento con el aspirante para identificar interés y programa.",
    quickOptions: DEFAULT_QUICK_OPTIONS,
  };
}
