import { useEffect, useRef, useState } from "react";
import { Form, required, useLogin, useNotify, useTranslate } from "ra-core";
import type { SubmitHandler, FieldValues } from "react-hook-form";
import { Link, useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/admin/text-input";
import { Notification } from "@/components/admin/notification";
import { useConfigurationContext } from "@/components/atomic-crm/root/ConfigurationContext.tsx";
import cucHorizontalLogo from "@/components/atomic-crm/root/logos/logo_cuc_horizontal_dark.svg";
import { SSOAuthButton } from "./SSOAuthButton";
import {
  disableEmailPasswordAuthentication,
  googleWorkplaceDomain,
} from "./authConfig";

/**
 * Login page displayed when authentication is enabled and the user is not authenticated.
 *
 * Automatically shown when an unauthenticated user tries to access a protected route.
 * Handles login via authProvider.login() and displays error notifications on failure.
 *
 * @see {@link https://marmelab.com/shadcn-admin-kit/docs/loginpage LoginPage documentation}
 * @see {@link https://marmelab.com/shadcn-admin-kit/docs/security Security documentation}
 */
export const LoginPage = (props: { redirectTo?: string }) => {
  const { darkModeLogo, title } = useConfigurationContext();
  const { redirectTo } = props;
  const [loading, setLoading] = useState(false);
  const hasDisplayedRecoveryNotification = useRef(false);
  const hasDisplayedOAuthError = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();
  const login = useLogin();
  const notify = useNotify();
  const translate = useTranslate();

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const oauthError = searchParams.get("error");
    if (!oauthError || hasDisplayedOAuthError.current) {
      return;
    }

    hasDisplayedOAuthError.current = true;
    const errorMap: Record<string, string> = {
      account_disabled:
        "Tu cuenta está deshabilitada. Contacta al administrador.",
      user_not_authorized:
        "Tu correo institucional no está autorizado en el CRM. Solicita acceso al administrador.",
      microsoft_token_exchange_failed:
        "No se pudo completar el inicio de sesión con Microsoft.",
      microsoft_auth_error:
        "No se pudo completar el inicio de sesión con Microsoft.",
      missing_id_token:
        "No se pudo completar el inicio de sesión con Microsoft.",
      missing_microsoft_email:
        "No se pudo obtener el correo electrónico desde Microsoft.",
    };
    const message = errorMap[oauthError] ?? oauthError;
    notify(message, { type: "error" });

    searchParams.delete("error");
    const nextSearch = searchParams.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : "",
      },
      { replace: true },
    );
  }, [location.pathname, location.search, navigate, notify]);

  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const shouldNotify = searchParams.get("passwordRecoveryEmailSent") === "1";

    if (!shouldNotify || hasDisplayedRecoveryNotification.current) {
      return;
    }

    hasDisplayedRecoveryNotification.current = true;
    notify("crm.auth.recovery_email_sent", {
      type: "success",
      messageArgs: {
        _: "If you're a registered user, you should receive a password recovery email shortly.",
      },
    });

    searchParams.delete("passwordRecoveryEmailSent");
    const nextSearch = searchParams.toString();
    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : "",
      },
      { replace: true },
    );
  }, [location.pathname, location.search, navigate, notify]);

  const handleSubmit: SubmitHandler<FieldValues> = (values) => {
    setLoading(true);
    login(values, redirectTo)
      .then(() => {
        setLoading(false);
      })
      .catch((error) => {
        setLoading(false);
        notify(
          typeof error === "string"
            ? error
            : typeof error === "undefined" || !error.message
              ? "ra.auth.sign_in_error"
              : error.message,
          {
            type: "error",
            messageArgs: {
              _:
                typeof error === "string"
                  ? error
                  : error && error.message
                    ? error.message
                    : undefined,
            },
          },
        );
      });
  };

  return (
    <div className="min-h-screen flex">
      <div className="relative grid w-full lg:grid-cols-2">
        <div className="relative hidden h-full flex-col justify-between p-12 text-white dark:border-r lg:flex overflow-hidden">
          <div className="absolute inset-0 bg-cuc-gradient" />
          <div className="relative z-20 flex items-center text-lg font-medium">
            <img className="h-7 mr-2.5" src={darkModeLogo} alt={title} />
            <span className="font-bold tracking-tight">{title}</span>
          </div>
          <div className="relative z-20 my-auto flex items-stretch gap-6 pl-2">
            <div className="w-1.5 rounded-full bg-white shrink-0" />
            <div className="space-y-2 py-2">
              <h2 className="text-4xl font-bold leading-tight tracking-tight text-white">
                {title}
              </h2>
              <p className="text-base font-light text-white/85">
                Gestión de relaciones y seguimiento institucional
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
        <div className="flex flex-col justify-center w-full p-4 lg:p-8">
          <div className="w-full space-y-6 lg:mx-auto lg:w-[350px]">
            <div className="text-center">
              <h1 className="text-2xl font-semibold tracking-tight">
                {translate("ra.auth.sign_in")}
              </h1>
            </div>
            {disableEmailPasswordAuthentication ? null : (
              <Form className="space-y-8" onSubmit={handleSubmit}>
                <TextInput
                  label="ra.auth.email"
                  source="email"
                  type="email"
                  validate={required()}
                />
                <TextInput
                  label="ra.auth.password"
                  source="password"
                  type="password"
                  validate={required()}
                />
                <div className="flex flex-col gap-4">
                  <Button
                    type="submit"
                    className="cursor-pointer"
                    disabled={loading}
                  >
                    {translate("ra.auth.sign_in")}
                  </Button>
                </div>
              </Form>
            )}
            {googleWorkplaceDomain ? (
              <SSOAuthButton className="w-full" domain={googleWorkplaceDomain}>
                {translate("crm.auth.sign_in_google_workspace", {
                  _: "Sign in with Google Workplace",
                })}
              </SSOAuthButton>
            ) : null}
            {disableEmailPasswordAuthentication ? null : (
              <div className="flex flex-col gap-2 text-center">
                <Link
                  to={"/sign-up"}
                  className="block text-sm font-medium text-primary hover:underline"
                >
                  ¿No tienes cuenta? Crear cuenta con código por correo
                </Link>
                <Link
                  to={"/forgot-password"}
                  className="block text-sm text-muted-foreground hover:underline"
                >
                  {translate("ra-supabase.auth.forgot_password", {
                    _: "Forgot password?",
                  })}
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
      <Notification />
    </div>
  );
};
