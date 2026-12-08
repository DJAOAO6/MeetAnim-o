import type { Metadata } from "next";
import { AccountSettings } from "@/components/account/account-settings";
import { SettingsFrame } from "@/components/settings/settings-frame";
import { getAccountOverview } from "@/lib/auth/account-actions";

export const metadata: Metadata = { title: "Mon compte" };

/** Paramètres › Mon compte : profil, e-mail, mot de passe, double authentification, appareils connectés. */
export default async function AccountPage() {
  const overview = await getAccountOverview();
  return (
    <SettingsFrame active={{ kind: "account", id: "compte" }} label="Mon compte">
      <AccountSettings overview={overview} />
    </SettingsFrame>
  );
}
