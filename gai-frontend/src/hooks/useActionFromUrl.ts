import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Atalho que chega pelo endereço (ex.: o "Nova despesa" do Resumo do projeto abre
 * `finance?new=1`): quando `name=1` está no endereço e a ação é permitida, executa
 * `run` uma vez e tira o parâmetro, para que voltar ou recarregar não abra de novo.
 */
export function useActionFromUrl(name: string, run: () => void, enabled = true) {
  const [params, setParams] = useSearchParams();
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  const requested = params.get(name) === '1';
  useEffect(() => {
    if (!requested || !enabled) return;
    latest.current();
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(name);
        return next;
      },
      { replace: true },
    );
  }, [requested, enabled, name, setParams]);
}
