import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, MailCheck } from "lucide-react";
import { useNotify, useTranslate } from "ra-core";
import { useForm, type SubmitHandler } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Notification } from "@/components/admin/notification";

import { useConfigurationContext } from "../root/ConfigurationContext";
import { markTabAuthenticated } from "../providers/neon/authProvider";
import type { SignUpData } from "../types";

export const SignupPage = () => {
  const queryClient = useQueryClient();
  const { darkModeLogo, lightModeLogo, title } = useConfigurationContext();
  const navigate = useNavigate();
  const translate = useTranslate();
  const notify = useNotify();

  const [step, setStep] = useState<"details" | "verify">("details");
  const [verificationToken, setVerificationToken] = useState<string>("");
  const [otpCode, setOtpCode] = useState<string>("");
  const [pendingData, setPendingData] = useState<SignUpData | null>(null);
  const [sendingCode, setSendingCode] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { isValid },
  } = useForm<SignUpData>({
    mode: "onChange",
  });

  const requestVerificationCode = async (data: SignUpData) => {
    setSendingCode(true);
    try {
      const res = await fetch("/api/auth/register/request-code", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: data.email }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        verificationToken?: string;
        message?: string;
      };
      if (!res.ok || !json.verificationToken) {
        throw new Error(
          json.message || "No se pudo enviar el código de verificación.",
        );
      }

      setPendingData(data);
      setVerificationToken(json.verificationToken);
      setStep("verify");
      notify(
        `Enviamos un código de 6 dígitos a ${data.email}. Revisa tu bandeja de entrada.`,
        { type: "success" },
      );
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Error al enviar el código de verificación.",
        { type: "error" },
      );
    } finally {
      setSendingCode(false);
    }
  };

  const onSubmitDetails: SubmitHandler<SignUpData> = async (data) => {
    if (data.password.length < 6) {
      notify("La contraseña debe tener al menos 6 caracteres.", {
        type: "error",
      });
      return;
    }
    await requestVerificationCode(data);
  };

  const onVerifyAndCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingData || !verificationToken) return;

    const cleanCode = otpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      notify("Ingresa el código de 6 dígitos enviado a tu correo.", {
        type: "error",
      });
      return;
    }

    setVerifying(true);
    try {
      const res = await fetch("/api/auth/register/verify", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...pendingData,
          code: cleanCode,
          verificationToken,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        message?: string;
      };
      if (!res.ok) {
        throw new Error(json.message || "No se pudo verificar el código.");
      }

      markTabAuthenticated();
      await queryClient.invalidateQueries();
      notify("Cuenta verificada y creada correctamente.", { type: "success" });
      navigate("/contacts", { replace: true });
    } catch (error) {
      notify(
        error instanceof Error
          ? error.message
          : "Error al verificar el código.",
        { type: "error" },
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-dvh p-8 flex flex-col">
      <div className="flex items-center gap-3">
        <img src={darkModeLogo} alt={title} className="[.light_&]:hidden h-7" />
        <img src={lightModeLogo} alt={title} className="[.dark_&]:hidden h-7" />
        <span className="text-xl font-bold tracking-tight text-primary dark:text-foreground">
          {title}
        </span>
      </div>
      <div className="flex-1 flex items-center justify-center py-8">
        <div className="w-full max-w-sm flex flex-col gap-4">
          <h1 className="text-2xl font-bold">Crear cuenta</h1>
          {step === "details" ? (
            <>
              <p className="text-sm text-muted-foreground">
                Regístrate con cualquier correo electrónico. Te enviaremos un
                código de 6 dígitos para verificar tu cuenta.
              </p>
              <form
                onSubmit={handleSubmit(onSubmitDetails)}
                className="space-y-4"
              >
                <div className="flex flex-col gap-2">
                  <Label htmlFor="first_name">
                    {translate("crm.auth.first_name", { _: "Nombre" })}
                  </Label>
                  <Input
                    {...register("first_name", { required: true })}
                    id="first_name"
                    type="text"
                    required
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="last_name">
                    {translate("crm.auth.last_name", { _: "Apellido" })}
                  </Label>
                  <Input
                    {...register("last_name", { required: true })}
                    id="last_name"
                    type="text"
                    required
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">
                    {translate("ra.auth.email", { _: "Correo electrónico" })}
                  </Label>
                  <Input
                    {...register("email", { required: true })}
                    id="email"
                    type="email"
                    placeholder="nombre@ejemplo.com"
                    required
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="password">
                    {translate("ra.auth.password", { _: "Contraseña" })}
                  </Label>
                  <Input
                    {...register("password", { required: true, minLength: 6 })}
                    id="password"
                    type="password"
                    placeholder="Mínimo 6 caracteres"
                    required
                  />
                </div>
                <Button
                  type="submit"
                  disabled={!isValid || sendingCode}
                  className="w-full cursor-pointer"
                >
                  {sendingCode ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                      Enviando código...
                    </>
                  ) : (
                    "Enviar código de verificación"
                  )}
                </Button>
              </form>
            </>
          ) : (
            <form onSubmit={onVerifyAndCreate} className="space-y-4">
              <div className="rounded-lg border p-4 bg-muted/40 flex items-start gap-3">
                <MailCheck className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <p className="text-sm text-muted-foreground">
                  Ingresa el código de 6 dígitos que enviamos a{" "}
                  <span className="font-medium text-foreground">
                    {pendingData?.email}
                  </span>
                  .
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="otp_code">Código de verificación</Label>
                <Input
                  id="otp_code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="123456"
                  value={otpCode}
                  onChange={(e) =>
                    setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  className="text-center tracking-[0.4em] text-lg font-mono"
                  required
                />
              </div>
              <Button
                type="submit"
                disabled={verifying || otpCode.length !== 6}
                className="w-full cursor-pointer"
              >
                {verifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    Verificando...
                  </>
                ) : (
                  "Verificar y crear cuenta"
                )}
              </Button>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  className="text-muted-foreground hover:underline cursor-pointer"
                  onClick={() => {
                    setStep("details");
                    setOtpCode("");
                  }}
                >
                  Cambiar correo
                </button>
                <button
                  type="button"
                  disabled={sendingCode}
                  className="text-primary hover:underline cursor-pointer"
                  onClick={() =>
                    pendingData && requestVerificationCode(pendingData)
                  }
                >
                  {sendingCode ? "Reenviando..." : "Reenviar código"}
                </button>
              </div>
            </form>
          )}
          <Link
            to="/login"
            className="block text-sm text-center text-muted-foreground hover:underline mt-2"
          >
            ¿Ya tienes cuenta? Iniciar sesión
          </Link>
        </div>
      </div>
      <Notification />
    </div>
  );
};

SignupPage.path = "/sign-up";
