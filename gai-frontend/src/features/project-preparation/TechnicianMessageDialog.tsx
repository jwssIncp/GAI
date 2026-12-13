import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/http';
import { ErrorState, LoadingState } from '@/components/base/States';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, ModalForm } from '@/components/ui/dialog';
import { formatDateTime } from '@/utils/format';
import { preparationApi, preparationKeys } from './preparationQueries';
import type { MessageChannel, TechnicianMessage } from './preparationTypes';

const SAVE_DELAY = 1200;

const settingLabels: Record<string, string> = {
  default_daily_rate: 'diária padrão',
  weekend_daily_rate: 'diária de sábado, domingo ou feriado',
  technician_payment_days: 'dias de pagamento dos técnicos',
};

/**
 * "Mensagem do projeto" ao técnico, como no sistema anterior: texto gerado no servidor pelo
 * modelo da organização (respostas do kick-off e Parâmetros financeiros), editável e salvo
 * sozinho no kick-off, com Restaurar original, Copiar e WhatsApp (sem destinatário: quem
 * envia escolhe o contato). Nada é enviado por esta tela.
 */
export function TechnicianMessageDialog({
  projectId,
  instance,
  canEdit,
  onClose,
  channel = 'guidance',
}: {
  projectId: number;
  instance: number;
  canEdit: boolean;
  onClose: () => void;
  /** guidance: mensagem ao técnico; group-message: mensagem do grupo do projeto. */
  channel?: MessageChannel;
}) {
  const group = channel === 'group-message';
  const client = useQueryClient();
  const key = ['preparation-message', channel, projectId, instance] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: () => preparationApi.message(projectId, instance, channel),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const [text, setText] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [restoring, setRestoring] = useState(false);
  const sent = useRef<string | null>(null);
  const data = query.data;
  const current = text ?? data?.text ?? '';
  const dirty = data !== undefined && text !== null && text !== data.text;

  const accept = (next: TechnicianMessage) => {
    client.setQueryData(key, next);
    void client.invalidateQueries({
      queryKey: [...preparationKeys.project(projectId), 'history', instance],
    });
  };
  const save = useMutation({
    mutationFn: (value: string) =>
      preparationApi.saveMessage(projectId, instance, channel, {
        version: data!.version,
        source_revision: data!.revision,
        text: value,
      }),
    onSuccess: (next, value) => {
      accept(next);
      setText((local) => (local === value ? null : local));
    },
  });
  const restore = useMutation({
    mutationFn: () => preparationApi.restoreMessage(projectId, instance, channel, data!.version),
    onSuccess: (next) => {
      accept(next);
      setText(null);
      setRestoring(false);
      setMessage('Mensagem restaurada: gerada de novo com as respostas atuais.');
    },
  });
  const conflict =
    (save.error instanceof ApiError && save.error.status === 409) ||
    (restore.error instanceof ApiError && restore.error.status === 409);

  useEffect(() => {
    if (!dirty || !canEdit || save.isPending || conflict || !current.trim()) return;
    if (sent.current === current && save.isError) return;
    const timer = setTimeout(() => {
      sent.current = current;
      save.mutate(current);
    }, SAVE_DELAY);
    return () => clearTimeout(timer);
  }, [dirty, canEdit, current, save, conflict]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(current);
      setMessage('Mensagem copiada. Nenhuma mensagem foi enviada.');
    } catch {
      setMessage('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  }

  function close() {
    if (dirty && canEdit && !conflict && current.trim() && !save.isPending) save.mutate(current);
    onClose();
  }

  return (
    <ModalForm open onOpenChange={(open) => !open && close()} title={group ? 'Mensagem do grupo' : 'Mensagem do projeto'}>
      {query.isLoading ? (
        <LoadingState label="Gerando mensagem" />
      ) : query.isError || !data ? (
        <ErrorState
          message={(query.error as Error | null)?.message ?? 'Mensagem indisponível'}
          onRetry={() => query.refetch()}
        />
      ) : (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            {group
              ? 'Descrição e primeira mensagem do grupo do projeto, com os dados do kick-off.'
              : 'Mensagem ao técnico.'}{' '}
            Revise e envie pelo WhatsApp; nada é enviado por esta tela.
          </p>
          {data.missing_settings.length ? (
            <div
              role="alert"
              className="rounded-lg border border-warning/70 bg-warning-subtle p-3 text-sm text-warning-text"
            >
              Faltam nos Parâmetros financeiros:{' '}
              {data.missing_settings.map((key) => settingLabels[key] ?? key).join(', ')}. As linhas que dependem deles
              ficaram fora da mensagem.
            </div>
          ) : null}
          {data.stale ? (
            <div
              role="alert"
              className="rounded-lg border border-warning/70 bg-warning-subtle p-3 text-sm text-warning-text"
            >
              As respostas do kick-off mudaram depois desta edição. Gere de novo para usar os dados atuais (a edição
              será descartada) ou confira o texto antes de enviar.
            </div>
          ) : null}
          {data.edited ? (
            <p className="text-xs text-muted-foreground">
              Editada
              {data.updated_by_name ? ` por ${data.updated_by_name}` : ''}
              {data.updated_at ? ` em ${formatDateTime(data.updated_at)}` : ''}.
            </p>
          ) : null}
          <textarea
            aria-label="Texto da mensagem"
            className="min-h-96 w-full rounded-lg border bg-background p-3 font-mono text-[13px] leading-5"
            value={current}
            readOnly={!canEdit}
            maxLength={15000}
            onChange={(event) => {
              setMessage('');
              setText(event.target.value);
            }}
          />
          <p role="status" className="min-h-5 text-xs text-muted-foreground">
            {conflict
              ? 'A mensagem foi alterada por outro usuário. Recarregue para ver a versão atual; sua edição não foi salva.'
              : save.isError
                ? `Não foi possível salvar: ${(save.error as Error).message}`
                : save.isPending
                  ? 'Salvando…'
                  : dirty
                    ? 'Alterações ainda não salvas.'
                    : data.edited
                      ? 'Edição salva.'
                      : ''}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {conflict ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setText(null);
                  save.reset();
                  restore.reset();
                  void query.refetch();
                }}
              >
                Recarregar
              </Button>
            ) : null}
            {canEdit && data.edited ? (
              <Button variant="secondary" onClick={() => setRestoring(true)}>
                {data.stale ? 'Gerar de novo' : 'Restaurar original'}
              </Button>
            ) : null}
            <Button variant="secondary" onClick={close}>
              Fechar
            </Button>
            <Button variant="secondary" onClick={() => void copy()}>
              Copiar
            </Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(current)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center rounded-[7px] bg-[#25D366] px-3 text-sm font-semibold text-white hover:bg-[#1EBE5A]"
            >
              WhatsApp
            </a>
          </div>
          {message ? (
            <p role="status" className="text-sm text-primary">
              {message}
            </p>
          ) : null}
        </div>
      )}
      <ConfirmDialog
        open={restoring}
        onOpenChange={setRestoring}
        title="Restaurar a mensagem original"
        description="A versão editada será descartada e a mensagem será gerada de novo com as respostas atuais. A ação fica no histórico."
        busy={restore.isPending}
        error={restore.isError ? (restore.error as Error).message : null}
        confirmLabel="Restaurar"
        onConfirm={() => restore.mutate()}
      />
    </ModalForm>
  );
}
