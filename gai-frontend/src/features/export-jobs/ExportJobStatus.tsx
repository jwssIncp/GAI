import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { exportJobsApi } from '@/api/endpoints';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/features/auth/usePermissions';
import { saveBlob } from '@/features/expenses/expensesApi';
import type { ExportJob } from '@/types/api';
import { canExportContent } from './exportContentPermissions';
import { exportJobKeys, useDownloadExportJob } from './exportJobsQueries';

const running = (job?: ExportJob) => !job || job.status === 'pending' || job.status === 'processing';

/**
 * Andamento de uma exportação pedida nesta tela, com o botão Baixar quando fica pronta.
 * Substitui o link para Exportações, que tirava o usuário da área em que estava.
 */
export function ExportJobStatus({ projectId, job: requested }: { projectId: number; job: ExportJob }) {
  const { hasPermission } = usePermissions();
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: exportJobKeys.detail(projectId, requested.id),
    queryFn: () => exportJobsApi.get(projectId, requested.id),
    initialData: requested,
    refetchInterval: (state) => (running(state.state.data) ? 3000 : false),
  });
  const download = useDownloadExportJob(projectId);
  const job = query.data ?? requested;
  const canDownload = hasPermission('export-jobs:download') && canExportContent(job.type, hasPermission);

  async function save() {
    setError(null);
    try {
      const result = await download.mutateAsync(job.id);
      saveBlob(result.blob, result.job.file_name || job.file_name || `exportacao-${job.id}.xlsx`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível baixar o arquivo.');
    }
  }

  const text =
    job.status === 'finished'
      ? `Exportação #${job.id} pronta.`
      : job.status === 'failed'
        ? `Exportação #${job.id} falhou. Tente pedir de novo.`
        : job.status === 'cancelled' || job.status === 'expired'
          ? `Exportação #${job.id} ${job.status === 'cancelled' ? 'cancelada' : 'expirada'}.`
          : `Exportação #${job.id} em preparação…`;
  return (
    <span role="status" className="inline-flex flex-wrap items-center gap-2">
      {text}
      {job.status === 'finished' && canDownload ? (
        <Button type="button" variant="outline" size="sm" loading={download.isPending} disabled={download.isPending} onClick={() => void save()}>
          <Download size={15} /> Baixar
        </Button>
      ) : null}
      {error ? <span className="text-destructive">{error}</span> : null}
    </span>
  );
}
