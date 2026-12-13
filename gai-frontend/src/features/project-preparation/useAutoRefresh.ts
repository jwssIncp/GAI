import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

export const AUTO_REFRESH_MS = 15_000;

/**
 * Há algo sendo editado na tela? Campo com foco, janela aberta ou gravação em andamento.
 * Nesses casos a atualização automática espera: nada digitado é descartado.
 */
export function isEditingNow() {
  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    (active.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName))
  )
    return true;
  return Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));
}

/**
 * Recarrega os dados a cada 15 s com a tela parada, como no sistema anterior. Se outro usuário
 * mudou algo, avisa. Não roda com a aba em segundo plano, com campo em edição ou enquanto uma
 * gravação deste usuário está em andamento (essas já recarregam sozinhas).
 */
export function useAutoRefresh<T>({
  enabled,
  data,
  refetch,
  onRemoteChange,
  interval = AUTO_REFRESH_MS,
}: {
  enabled: boolean;
  data: T | undefined;
  refetch: () => Promise<{ data?: T }>;
  onRemoteChange: () => void;
  interval?: number;
}) {
  const client = useQueryClient();
  const latest = useRef({ data, refetch, onRemoteChange });
  useEffect(() => {
    latest.current = { data, refetch, onRemoteChange };
  });
  useEffect(() => {
    if (!enabled) return;
    let running = false;
    const timer = window.setInterval(() => {
      if (running || document.hidden || isEditingNow()) return;
      if (client.isMutating() > 0 || client.isFetching() > 0) return;
      const before = latest.current.data;
      running = true;
      void latest.current
        .refetch()
        .then((result) => {
          // Dados iguais voltam com a mesma referência (compartilhamento estrutural do cache).
          if (before !== undefined && result.data !== undefined && result.data !== before)
            latest.current.onRemoteChange();
        })
        .catch(() => undefined)
        .finally(() => {
          running = false;
        });
    }, interval);
    return () => window.clearInterval(timer);
  }, [enabled, interval, client]);
}
