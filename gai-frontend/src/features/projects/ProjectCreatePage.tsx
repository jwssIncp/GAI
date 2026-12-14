import { useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageContainer } from "@/components/base/PageContainer";
import { PageHeader } from "@/components/base/PageHeader";
import { usePermissions } from "@/features/auth/usePermissions";
import type { Project } from "@/types/api";
import { ProjectForm } from "./ProjectForm";
import { useProjectCreation } from "./useProjectCreation";

export function ProjectCreatePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { hasPermission } = usePermissions();
  const { submit, busy } = useProjectCreation();
  const created = useRef<Project | null>(null);
  const back = params.get("return_to");
  const destination = hasPermission("projects:read")
    ? back && /^\/app\/projects(?:\?|$)/.test(back)
      ? back
      : "/app/projects"
    : "/app/dashboard";
  return (
    <PageContainer>
      <PageHeader
        title="Novo projeto"
        description="Cadastre o essencial agora; o restante pode ser completado depois."
      />
      <section className="premium-panel max-w-3xl p-5 sm:p-8">
        <ProjectForm
          mode="create"
          busy={busy}
          onCancel={() => navigate(destination)}
          onSubmit={async (payload, contract) => {
            created.current = await submit(payload, contract);
          }}
          onComplete={() =>
            navigate(
              created.current && hasPermission("projects:read")
                ? `/app/projects/${created.current.id}/summary`
                : destination,
            )
          }
        />
      </section>
    </PageContainer>
  );
}
