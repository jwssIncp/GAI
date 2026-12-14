import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { PageContainer } from '@/components/base/PageContainer';

import { ProjectExpensesPage } from '@/features/expenses/ProjectExpensesPage';
import { useProjectLabel } from '@/features/projects/useProjectLabel';

/**
 * Projeto › Financeiro › Despesas (etapa 4 da paridade, doc 06 §3.2). A remuneração
 * (diárias) tem aba própria; o endereço antigo ?tab=payments redireciona.
 */
export function ProjectFinancePage() {
  const projectId = Number(useParams().projectId);
  const projectLabel = useProjectLabel(projectId);
  const [searchParams] = useSearchParams();
  // Aberta pelo Financeiro (/app/finance/expenses/:id) ou pelo projeto: o redirecionamento fica no mesmo módulo.
  const fromFinance = useLocation().pathname.startsWith('/app/finance/');
  if (searchParams.get('tab') === 'payments') {
    // Mantém os demais parâmetros (ex.: new=1 do atalho "Novo pagamento").
    const rest = new URLSearchParams(searchParams);
    rest.delete('tab');
    const query = rest.toString() ? `?${rest}` : '';
    return <Navigate to={(fromFinance ? `/app/finance/remuneration/${projectId}` : `/app/projects/${projectId}/finance/remuneration`) + query} replace />;
  }

  return (
    <PageContainer>
      {/* o cabeçalho (com as ações) fica em ProjectExpensesPage, que tem o estado dos diálogos */}
      <ProjectExpensesPage
        projectId={projectId}
        description={`${projectLabel}. Despesas, adiantamentos, prestação de contas (lotes de reembolso ao cliente) e comprovantes.`}
      />
    </PageContainer>
  );
}
