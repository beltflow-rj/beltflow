import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <Logo className="mb-8" height={36} />
      <main id="conteudo" className="w-full max-w-md">
        {children}
      </main>
    </div>
  );
}
