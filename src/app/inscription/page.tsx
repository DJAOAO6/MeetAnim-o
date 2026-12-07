import type { Metadata } from "next";
import Link from "next/link";
import { AnimeoLogo } from "@/components/brand/animeo-logo";
import { Card } from "@/components/ui/card";
import { buttonBaseClassName, buttonSizeClassName, buttonVariantClassName } from "@/components/ui/button-styles";

export const metadata: Metadata = { title: "Inscription" };

/**
 * /inscription sans lien d'invitation (audit du 2026-12-07, A15) : on
 * n'ouvre pas de compte librement, on le dit au lieu d'une page introuvable.
 */
export default function SignupWithoutInvitationPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-animeo-bg px-6 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <AnimeoLogo className="mx-auto" size="hero" priority />
        </div>
        <Card className="p-6 sm:p-8">
          <h1 className="text-xl font-semibold text-animeo-dark">Accès sur invitation</h1>
          <p className="mt-2 text-sm text-animeo-muted">
            1002 Pattes s’ouvre pour l’instant à quelques praticiens invités. Si vous avez reçu une invitation, suivez le lien de l’e-mail : il crée votre compte.
          </p>
          <Link href="/login" className={`mt-6 w-full ${buttonBaseClassName} ${buttonVariantClassName.secondary} ${buttonSizeClassName.md}`}>Se connecter</Link>
        </Card>
      </div>
    </main>
  );
}
