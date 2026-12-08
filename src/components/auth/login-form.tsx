"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { login, type LoginState } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Eye, EyeOff } from "lucide-react";

const inputClassName = "h-12 w-full rounded-md border border-animeo-border-strong bg-animeo-surface px-4 text-[15px] text-animeo-dark outline-none transition placeholder:text-animeo-subtle focus:border-animeo aria-invalid:border-animeo-danger";

/**
 * Formulaire de connexion (lot 5, A13). L'erreur s'affiche sous le mot de
 * passe, au même endroit quel que soit le motif (identifiants, invitation
 * expirée, vérification en attente), et l'adresse saisie reste en place :
 * l'action du formulaire remet les champs à zéro, l'adresse est donc tenue ici.
 */
export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, undefined);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const error = state?.error;

  return (
    <div>
      <h1 className="text-2xl font-semibold text-animeo-dark">Connexion</h1>
      <p className="mt-1.5 text-[15px] leading-relaxed text-animeo-muted">Votre espace professionnel. Pas encore de compte ? Le lien reçu par e-mail sert à le créer.</p>

      <form action={action} className="mt-7">
        <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-animeo-dark">Adresse e-mail</label>
        <input
          id="login-email"
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="vous@exemple.fr"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
          className={inputClassName}
        />

        <div className="mb-1.5 mt-5 flex items-center justify-between gap-3">
          <label htmlFor="login-password" className="text-sm font-medium text-animeo-dark">Mot de passe</label>
          <Link href="/mot-de-passe-oublie" className="text-sm font-medium text-animeo hover:underline">Mot de passe oublié ?</Link>
        </div>
        <div className="relative">
          <input
            id="login-password"
            type={showPassword ? "text" : "password"}
            name="password"
            required
            autoComplete="current-password"
            placeholder="••••••••"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "login-error" : undefined}
            className={`${inputClassName} pr-12`}
          />
          <div className="absolute right-0.5 top-0.5">
            <IconButton label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"} aria-pressed={showPassword} onClick={() => setShowPassword((current) => !current)} tooltipAlign="end" className="border-transparent! bg-transparent!">
              {showPassword ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
            </IconButton>
          </div>
        </div>

        {error ? (
          <p id="login-error" role="alert" className="mt-2 rounded-md border border-animeo-danger-border bg-animeo-danger-soft px-3 py-2.5 text-sm text-animeo-danger">{error}</p>
        ) : null}

        <Button type="submit" disabled={pending} className="mt-6 h-12 w-full text-[15px]">{pending ? "Connexion…" : "Se connecter"}</Button>
      </form>
    </div>
  );
}
