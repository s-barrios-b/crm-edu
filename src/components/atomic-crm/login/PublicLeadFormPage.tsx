import { useEffect, useState } from "react";
import { CheckCircle2, GraduationCap, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfigurationContext } from "../root/ConfigurationContext";
import cucHorizontalLogo from "../root/logos/logo_cuc_horizontal_dark.svg";

interface LeadOptions {
  niveles: string[];
  programas: string[];
  modalidades: string[];
  cohortes: string[];
}

const FALLBACK_OPTIONS: LeadOptions = {
  niveles: ["Pregrado", "Especialización", "Maestría", "Doctorado"],
  programas: ["Maestría en Educación", "Doctorado en Educación"],
  modalidades: ["Presencial", "Virtual", "Híbrida"],
  cohortes: ["2026-2", "2027-1"],
};

export const PublicLeadFormPage = () => {
  const { darkModeLogo, title } = useConfigurationContext();
  const [options, setOptions] = useState<LeadOptions>(FALLBACK_OPTIONS);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [nivelPosgrado, setNivelPosgrado] = useState("Pregrado");
  const [programaPosgrado, setProgramaPosgrado] = useState("");
  const [modalidad, setModalidad] = useState("Presencial");
  const [cohorte, setCohorte] = useState("2026-2");
  const [notes, setNotes] = useState("");
  const [website, setWebsite] = useState(""); // honeypot

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    fetch("/api/public/lead-options")
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { data?: Partial<LeadOptions> } | null) => {
        if (!payload?.data) return;
        const nextCohortes = payload.data.cohortes?.length
          ? payload.data.cohortes
          : FALLBACK_OPTIONS.cohortes;
        setOptions({
          niveles: payload.data.niveles?.length
            ? payload.data.niveles
            : FALLBACK_OPTIONS.niveles,
          programas: payload.data.programas?.length
            ? payload.data.programas
            : FALLBACK_OPTIONS.programas,
          modalidades: payload.data.modalidades?.length
            ? payload.data.modalidades
            : FALLBACK_OPTIONS.modalidades,
          cohortes: nextCohortes,
        });
        if (nextCohortes[0]) {
          setCohorte(nextCohortes[0]);
        }
      })
      .catch(() => {
        // Keep fallback options
      });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    if (!programaPosgrado.trim()) {
      setErrorMessage("Selecciona un programa de interés antes de enviar.");
      return;
    }
    setSubmitting(true);

    try {
      const res = await fetch("/api/public/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          nivel_posgrado: nivelPosgrado,
          programa_posgrado: programaPosgrado,
          modalidad,
          cohorte: cohorte.trim(),
          notes: notes.trim(),
          website,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(
          body.message ||
            "No se pudo registrar tu solicitud. Intenta nuevamente.",
        );
      }
      setSubmitted(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Error inesperado al enviar la solicitud.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setFirstName("");
    setLastName("");
    setEmail("");
    setPhone("");
    setProgramaPosgrado("");
    setCohorte(options.cohortes[0] || "");
    setNotes("");
    setWebsite("");
    setErrorMessage(null);
    setSubmitted(false);
  };

  return (
    <div className="min-h-dvh flex bg-background">
      <div className="container relative grid flex-col items-center justify-center sm:max-w-none lg:grid-cols-12 lg:px-0">
        <div className="relative hidden h-full flex-col justify-between p-12 text-white lg:col-span-5 lg:flex overflow-hidden">
          <div className="absolute inset-0 bg-cuc-gradient" />
          <div className="relative z-20 flex items-center text-lg font-medium">
            <img className="h-7 mr-2.5" src={darkModeLogo} alt={title} />
            <span className="font-bold tracking-tight">{title}</span>
          </div>
          <div className="relative z-20 my-auto flex items-stretch gap-5 pl-2">
            <div className="w-1.5 rounded-full bg-white shrink-0" />
            <div className="space-y-3 py-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                <GraduationCap className="h-4 w-4" />
                Posgrados — Maestrías y Doctorados
              </div>
              <h2 className="text-3xl font-bold leading-tight tracking-tight text-white">
                Solicita asesoría personalizada
              </h2>
              <p className="text-sm text-white/85 max-w-md">
                Déjanos tus datos y un asesor académico de la Universidad de la
                Costa se comunicará contigo para acompañarte en tu proceso de
                admisión.
              </p>
            </div>
          </div>
          <div className="relative z-20 flex justify-end">
            <img
              className="h-10 opacity-95"
              src={cucHorizontalLogo}
              alt="CUC Universidad de la Costa"
            />
          </div>
        </div>

        <div className="lg:col-span-7 p-6 sm:p-10 flex items-center justify-center">
          <div className="w-full max-w-xl space-y-6">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight">
                Formulario de interés en Posgrados
              </h1>
              <p className="text-sm text-muted-foreground">
                Completa tus datos para recibir información sobre planes de
                estudio, becas, financiación y fechas de admisión.
              </p>
            </div>

            {submitted ? (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-6 text-center space-y-4">
                <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" />
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold">
                    ¡Gracias por registrar tu interés!
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    Hemos asignado tu solicitud a un asesor de Posgrados de la
                    Universidad de la Costa. Muy pronto nos pondremos en
                    contacto contigo.
                  </p>
                </div>
                <Button type="button" variant="outline" onClick={resetForm}>
                  Enviar otra solicitud
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {/* Honeypot anti-spam */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="lead_website">Sitio web</label>
                  <input
                    id="lead_website"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                {errorMessage ? (
                  <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    {errorMessage}
                  </div>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="lead_first_name">Nombre *</Label>
                    <Input
                      id="lead_first_name"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Ej.: Laura"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="lead_last_name">Apellido *</Label>
                    <Input
                      id="lead_last_name"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Ej.: Gómez"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="lead_email">Correo electrónico *</Label>
                    <Input
                      id="lead_email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nombre@correo.com"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="lead_phone">Teléfono / WhatsApp</Label>
                    <Input
                      id="lead_phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="Ej.: 300 123 4567"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="lead_nivel">Nivel de estudios</Label>
                    <Select
                      value={nivelPosgrado}
                      onValueChange={(val) => {
                        if (val) setNivelPosgrado(val);
                      }}
                    >
                      <SelectTrigger
                        id="lead_nivel"
                        className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl shadow-md">
                        {options.niveles.map((item) => (
                          <SelectItem
                            key={item}
                            value={item}
                            className="rounded-md text-sm"
                          >
                            {item}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="lead_modalidad">Modalidad</Label>
                    <Select
                      value={modalidad}
                      onValueChange={(val) => {
                        if (val) setModalidad(val);
                      }}
                    >
                      <SelectTrigger
                        id="lead_modalidad"
                        className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl shadow-md">
                        {options.modalidades.map((item) => (
                          <SelectItem
                            key={item}
                            value={item}
                            className="rounded-md text-sm"
                          >
                            {item}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="lead_programa">Programa de interés *</Label>
                    <Select
                      value={programaPosgrado || "__none__"}
                      onValueChange={(val) =>
                        setProgramaPosgrado(
                          !val || val === "__none__" ? "" : val,
                        )
                      }
                    >
                      <SelectTrigger
                        id="lead_programa"
                        className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none"
                      >
                        <SelectValue placeholder="Selecciona un programa..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl shadow-md">
                        <SelectItem
                          value="__none__"
                          className="rounded-md text-sm"
                        >
                          Selecciona un programa...
                        </SelectItem>
                        {options.programas.map((item) => (
                          <SelectItem
                            key={item}
                            value={item}
                            className="rounded-md text-sm"
                          >
                            {item}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="lead_cohorte">Cohorte / Periodo</Label>
                    <Select
                      value={cohorte || "__none__"}
                      onValueChange={(val) =>
                        setCohorte(!val || val === "__none__" ? "" : val)
                      }
                    >
                      <SelectTrigger
                        id="lead_cohorte"
                        className="h-9 w-full rounded-lg border-input bg-background px-2.5 text-sm shadow-none"
                      >
                        <SelectValue placeholder="Selecciona una cohorte..." />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl shadow-md">
                        <SelectItem
                          value="__none__"
                          className="rounded-md text-sm"
                        >
                          Selecciona una cohorte...
                        </SelectItem>
                        {options.cohortes.map((item) => (
                          <SelectItem
                            key={item}
                            value={item}
                            className="rounded-md text-sm"
                          >
                            {item}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="lead_notes">
                    Comentarios o preguntas (opcional)
                  </Label>
                  <Textarea
                    id="lead_notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Cuéntanos sobre tus objetivos o dudas sobre horarios y financiación..."
                  />
                </div>

                <Button
                  type="submit"
                  className="w-full cursor-pointer"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      Enviando solicitud...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4 mr-2" />
                      Solicitar información
                    </>
                  )}
                </Button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

PublicLeadFormPage.path = "interesado";
