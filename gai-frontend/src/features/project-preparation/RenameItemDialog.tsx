import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ErrorState, LoadingState } from '@/components/base/States';
import { Button } from '@/components/ui/button';
import { ModalForm } from '@/components/ui/dialog';
import { ApiError } from '@/api/http';
import { preparationApi, usePreparationMutation } from './preparationQueries';

/**
 * Edita o nome de um item a partir da linha do kick-off, como no sistema anterior. O texto
 * fica no modelo da organização (nova versão); os kick-offs em andamento recebem o novo texto e
 * os concluídos continuam como foram fechados.
 */
export function RenameItemDialog({
  projectId,
  instance,
  questionId,
  onClose,
  onDone,
}: {
  projectId: number;
  instance: number;
  questionId: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const client = useQueryClient();
  const current = useQuery({
    queryKey: ['preparation-question-label', projectId, instance, questionId],
    queryFn: () => preparationApi.questionLabel(projectId, instance, questionId),
    retry: false,
    gcTime: 0,
  });
  const [draft, setDraft] = useState<string>();
  const text = draft ?? current.data?.label ?? '';
  const mutation = usePreparationMutation(projectId, (label: string) =>
    preparationApi.renameQuestion(projectId, instance, questionId, {
      template_version: current.data!.template_version,
      label,
    }),
  );
  function save(label: string) {
    const clean = label.replace(/\s+/g, ' ').trim();
    if (!clean || !current.data) return;
    mutation.mutate(clean, {
      onSuccess: (result) => {
        void client.invalidateQueries({ queryKey: ['preparation-templates'] });
        onDone(
          !result.changed
            ? 'O texto do item não mudou.'
            : `Item atualizado no modelo (versão ${result.template_version}). ${
                result.migrated === 1
                  ? '1 kick-off em andamento passou a usar o novo texto'
                  : `${result.migrated} kick-offs em andamento passaram a usar o novo texto`
              }; os concluídos continuam como foram fechados.`,
        );
      },
    });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    save(text);
  }
  const conflict =
    mutation.error instanceof ApiError && mutation.error.status === 409;
  return (
    <ModalForm open onOpenChange={(open) => !open && onClose()} title="Editar item">
      {current.isLoading ? (
        <LoadingState label="Carregando item" />
      ) : current.isError ? (
        <ErrorState message={(current.error as Error).message} />
      ) : current.data ? (
        <form className="grid gap-4" onSubmit={submit}>
          <label className="grid gap-1.5 text-sm font-medium">
            Texto do item
            <textarea
              aria-label="Texto do item"
              autoFocus
              required
              maxLength={500}
              rows={3}
              className="rounded-md border bg-background px-3 py-2 text-sm"
              value={text}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  save(text);
                }
              }}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Texto original: {current.data.original_label}
          </p>
          <p className="text-xs text-muted-foreground">
            Publica uma nova versão do modelo da organização. Os kick-offs em andamento
            passam a usar o novo texto; os concluídos continuam como foram fechados.
          </p>
          {mutation.isError ? (
            <ErrorState
              message={
                conflict
                  ? 'O modelo foi alterado por outro usuário ou o kick-off não está mais em andamento. Feche e abra a edição de novo.'
                  : (mutation.error as Error).message
              }
            />
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            {current.data.original_label !== current.data.label ? (
              <Button
                type="button"
                variant="ghost"
                disabled={mutation.isPending}
                onClick={() => save(current.data!.original_label)}
              >
                Restaurar texto original
              </Button>
            ) : null}
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={mutation.isPending || !text.trim()}
            >
              {mutation.isPending ? 'Salvando…' : 'Salvar'}
            </Button>
          </div>
        </form>
      ) : null}
    </ModalForm>
  );
}
