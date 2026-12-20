import { PageHeader } from "@/components/app/page-header";

/**
 * Título das páginas do portal (o h1). Para o responsável, a frase diz de quem são os dados; para o
 * aluno, o que a página mostra.
 */
export function PortalPageTitle({
  title,
  description,
  guardianDescription,
  studentName,
  forGuardian,
}: {
  title: string;
  /** Frase para o próprio aluno. */
  description: string;
  /**
   * Frase para o responsável, com o nome do aluno (a mesma da do aluno, na terceira pessoa).
   * Sem ela, só "De <nome>.".
   */
  guardianDescription?: (studentName: string) => string;
  studentName: string;
  forGuardian: boolean;
}) {
  return (
    <PageHeader
      title={title}
      description={
        forGuardian
          ? guardianDescription
            ? guardianDescription(studentName)
            : `De ${studentName}.`
          : description
      }
      className="mb-6 lg:mb-8"
    />
  );
}
