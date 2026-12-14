import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { useActionFromUrl } from './useActionFromUrl';

function Page({ run, enabled }: { run: () => void; enabled: boolean }) {
  useActionFromUrl('new', run, enabled);
  return <p data-testid="search">{useLocation().search}</p>;
}
const mount = (run: () => void, enabled = true, url = '/tela?new=1&page=2') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/tela" element={<Page run={run} enabled={enabled} />} />
      </Routes>
    </MemoryRouter>,
  );

describe('useActionFromUrl', () => {
  it('executa a ação uma vez e tira o parâmetro, mantendo os outros', async () => {
    const run = vi.fn();
    mount(run);
    expect(await screen.findByText('?page=2')).toBeInTheDocument();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('sem permissão (desligado) não executa nem mexe no endereço', () => {
    const run = vi.fn();
    mount(run, false);
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByTestId('search')).toHaveTextContent('?new=1&page=2');
  });

  it('sem o parâmetro não faz nada', () => {
    const run = vi.fn();
    mount(run, true, '/tela?page=2');
    expect(run).not.toHaveBeenCalled();
  });
});
