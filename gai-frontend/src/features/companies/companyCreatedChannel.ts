import { useEffect, useRef } from "react";

/**
 * Aviso entre abas: a empresa cadastrada numa aba aberta pelo atalho
 * "Nova empresa" do cadastro de projeto chega à aba do projeto, que a seleciona.
 */
export type CreatedCompany = {
  id: number;
  name: string;
  organization_id: number;
};

const CHANNEL = "gai-company-created";

function openChannel(): BroadcastChannel | null {
  return typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel(CHANNEL);
}

export function announceCompanyCreated(company: CreatedCompany) {
  const channel = openChannel();
  if (!channel) return;
  channel.postMessage(company);
  channel.close();
}

export function useCompanyCreated(onCreated: (company: CreatedCompany) => void) {
  const handler = useRef(onCreated);
  useEffect(() => {
    handler.current = onCreated;
  });
  useEffect(() => {
    const channel = openChannel();
    if (!channel) return;
    channel.onmessage = (event: MessageEvent<CreatedCompany>) => {
      if (event.data && typeof event.data.id === "number")
        handler.current(event.data);
    };
    return () => channel.close();
  }, []);
}
