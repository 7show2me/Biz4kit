import { Button } from "@Biz4kit/ui/components/button";
import { Input } from "@Biz4kit/ui/components/input";
import { Label } from "@Biz4kit/ui/components/label";
import { useState } from "react";
import type { FormEvent } from "react";

export interface DevPasswordInput {
  email: string;
  mode: "sign-in" | "sign-up";
  name: string;
  password: string;
}

// Dev only: email + password sign-in through Better Auth, so the sale loop can be tried
// without Google. The login route renders it only when the build is not production.
export function DevPasswordForm({
  onSubmit,
  pending = false,
}: {
  onSubmit: (input: DevPasswordInput) => void;
  pending?: boolean;
}) {
  const [mode, setMode] = useState<DevPasswordInput["mode"]>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({ email: email.trim(), mode, name: name.trim(), password });
  };

  return (
    <form
      className="border-border rounded-card mt-6 flex w-full max-w-80 flex-col gap-2 border border-dashed p-4 text-left"
      data-dev-login
      onSubmit={submit}
    >
      <p className="text-caption text-muted-foreground">
        Dev only: email and password
      </p>
      {mode === "sign-up" ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor="dev-name">Name</Label>
          <Input
            autoComplete="name"
            id="dev-name"
            onChange={(e) => setName(e.target.value)}
            required
            value={name}
          />
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="dev-email">Email</Label>
        <Input
          autoComplete="email"
          id="dev-email"
          onChange={(e) => setEmail(e.target.value)}
          required
          type="email"
          value={email}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="dev-password">Password</Label>
        <Input
          autoComplete={
            mode === "sign-up" ? "new-password" : "current-password"
          }
          id="dev-password"
          minLength={8}
          onChange={(e) => setPassword(e.target.value)}
          required
          type="password"
          value={password}
        />
      </div>
      <Button disabled={pending} type="submit">
        {mode === "sign-up" ? "Create account" : "Sign in"}
      </Button>
      <Button
        onClick={() => setMode(mode === "sign-up" ? "sign-in" : "sign-up")}
        size="sm"
        type="button"
        variant="ghost"
      >
        {mode === "sign-up" ? "I have an account" : "Create a dev account"}
      </Button>
    </form>
  );
}
