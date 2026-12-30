import { useState } from "react";
import { Form, required, useNotify, useRedirect, useTranslate } from "ra-core";
import { useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/admin/text-input";
import { Layout } from "./AuthLayout";
import { markTabAuthenticated } from "../providers/neon/authProvider";

interface SetPasswordFormData {
  password: string;
  confirmPassword: string;
}

export const SetPasswordPage = () => {
  const [loading, setLoading] = useState(false);
  const location = useLocation();
  const redirect = useRedirect();
  const searchParams = new URLSearchParams(location.search);
  const token =
    searchParams.get("token") ||
    new URLSearchParams(window.location.search).get("token");

  const notify = useNotify();
  const translate = useTranslate();

  const validate = (values: SetPasswordFormData) => {
    const errors: Partial<Record<keyof SetPasswordFormData, string>> = {};
    if (!values.password || values.password.length < 6) {
      errors.password = "La contraseña debe tener al menos 6 caracteres.";
    }
    if (values.password !== values.confirmPassword) {
      errors.confirmPassword = "ra-supabase.validation.password_mismatch";
      if (!errors.password) {
        errors.password = "ra-supabase.validation.password_mismatch";
      }
    }
    return errors;
  };

  if (!token) {
    if (process.env.NODE_ENV === "development") {
      console.error("Missing reset token for set password");
    }
    return (
      <Layout>
        <p>{translate("ra-supabase.auth.missing_tokens")}</p>
      </Layout>
    );
  }

  const submit = async (values: SetPasswordFormData) => {
    try {
      setLoading(true);
      const res = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          token,
          password: values.password,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Failed to update password");
      }
      markTabAuthenticated();
      redirect("/");
    } catch (error: any) {
      notify(
        typeof error === "string"
          ? error
          : typeof error === "undefined" || !error.message
            ? "ra.auth.sign_in_error"
            : error.message,
        {
          type: "warning",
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
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="flex flex-col space-y-2 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          {translate("ra-supabase.set_password.new_password", {
            _: "Choose your password",
          })}
        </h1>
      </div>
      <Form
        className="space-y-8"
        onSubmit={submit as any}
        validate={validate as any}
      >
        <TextInput
          label={translate("ra.auth.password", {
            _: "Password",
          })}
          autoComplete="new-password"
          source="password"
          type="password"
          validate={required()}
        />
        <TextInput
          label={translate("crm.auth.confirm_password", {
            _: "Confirm password",
          })}
          autoComplete="new-password"
          source="confirmPassword"
          type="password"
          validate={required()}
        />
        <Button type="submit" className="cursor-pointer" disabled={loading}>
          {translate("ra.action.save")}
        </Button>
      </Form>
    </Layout>
  );
};

SetPasswordPage.path = "set-password";
