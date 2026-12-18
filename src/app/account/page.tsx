import type { Metadata } from "next";
import Link from "next/link";

import { AuthedShell } from "@/components/app/authed-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";

import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Minha conta" };

export default async function AccountPage() {
  const user = await requireUser("/account");

  return (
    <AuthedShell nextPath="/account">
      <h1 className="text-2xl font-bold">Minha conta</h1>
      <div className="mt-6 grid max-w-xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Dados pessoais</h2>
            </CardTitle>
            <CardDescription>E-mail: {user.email}</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm fullName={user.fullName} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Segurança</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Link
              className="text-primary text-sm underline-offset-4 hover:underline"
              href="/update-password"
            >
              Alterar senha
            </Link>
          </CardContent>
        </Card>
      </div>
    </AuthedShell>
  );
}
