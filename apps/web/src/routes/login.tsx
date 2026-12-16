import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { DevPasswordForm } from "@/components/auth/dev-password-form";
import type { DevPasswordInput } from "@/components/auth/dev-password-form";
import { SignInView } from "@/components/auth/sign-in-view";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/login")({
  component: LoginPage,
  staticData: { screen: "login" },
});

function LoginPage() {
  const [pending, setPending] = useState(false);
  const navigate = useNavigate();

  const signInWithGoogle = async () => {
    setPending(true);
    // Where a signed-in user lands is decided once workspaces exist (WBS 1.4).
    const { error } = await authClient.signIn.social({
      callbackURL: `${window.location.origin}/`,
      provider: "google",
    });
    if (error) {
      setPending(false);
      toast.error(error.message ?? "Google sign-in failed.");
    }
  };

  // Dev only (not in a production build): Better Auth email + password.
  const devPassword = async ({
    mode,
    name,
    email,
    password,
  }: DevPasswordInput) => {
    setPending(true);
    const { error } =
      mode === "sign-up"
        ? await authClient.signUp.email({ email, name, password })
        : await authClient.signIn.email({ email, password });
    setPending(false);
    if (error) {
      toast.error(error.message ?? "Sign-in failed.");
      return;
    }
    await navigate({ to: "/" });
  };

  return (
    <SignInView
      devLogin={
        import.meta.env.PROD ? null : (
          <DevPasswordForm onSubmit={devPassword} pending={pending} />
        )
      }
      onGoogle={signInWithGoogle}
      pending={pending}
    />
  );
}
