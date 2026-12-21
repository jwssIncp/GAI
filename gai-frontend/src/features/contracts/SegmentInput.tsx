import { useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePermissions } from "@/features/auth/usePermissions";
import { contractsApi } from "./contractsApi";

/**
 * Campo Segmento com os segmentos já usados nos contratos como sugestão.
 * Aceita segmento novo; a sugestão só evita grafias diferentes para o mesmo
 * segmento ("Saúde", "SAUDE"), que separam os projetos nos filtros do Painel.
 */
export function SegmentInput({
  name,
  className,
  defaultValue,
  organizationId,
  placeholder,
  disabled,
  required,
  ...aria
}: {
  name: string;
  className?: string;
  defaultValue?: string;
  /** Só para o administrador da plataforma, que escolhe a organização. */
  organizationId?: number;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  /** Repassados pelo FormField para ligar rótulo, erro e dica ao campo. */
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const listId = useId();
  const { hasPermission, isPlatformAdmin } = usePermissions();
  const options = useQuery({
    queryKey: ["contracts", "segment-options", organizationId ?? null],
    queryFn: () => contractsApi.segmentOptions(organizationId),
    enabled:
      hasPermission("contracts:read") && (!isPlatformAdmin || !!organizationId),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const segments = options.data ?? [];
  return (
    <>
      <input
        {...aria}
        className={className}
        name={name}
        maxLength={120}
        defaultValue={defaultValue}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        autoComplete="off"
        list={segments.length ? listId : undefined}
      />
      {segments.length ? (
        <datalist id={listId}>
          {segments.map((segment) => (
            <option key={segment} value={segment} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}
