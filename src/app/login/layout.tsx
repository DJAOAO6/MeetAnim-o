import type { ReactNode } from "react";
import type { Metadata } from "next";
import { appMetadata } from "@/lib/app-metadata";

export const metadata: Metadata = appMetadata;

export default function LoginLayout({ children }: { children: ReactNode }) {
  return children;
}
