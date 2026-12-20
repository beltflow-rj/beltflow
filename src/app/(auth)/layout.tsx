import { AuthFrame } from "@/components/auth/auth-frame";

/** Telas de entrada (login, criar conta, esqueci a senha): o painel da marca e o formulário. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <AuthFrame>{children}</AuthFrame>;
}
