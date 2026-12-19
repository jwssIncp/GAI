# Cadastro e edição de projeto mais simples (referência: Netlify)

Data: 14/12/2026. Nada implementado ainda.

## 1. Como é no Netlify

Um único modal "Novo projeto" / "Editar projeto", com rolagem, botões Cancelar, Salvar e (na edição) Excluir. Todos os campos estão na mesma tela:

| Campo | Obrigatório | Observação |
|---|---|---|
| Nome do projeto | sim | |
| Empresa | não | texto livre com sugestões |
| Ano | sim | |
| Segmento | sim | texto com sugestões |
| UF | não | 2 letras |
| Tipo | não | Privado / Público |
| Origem | não | Recorrente, Inbound, Outbound Novo, Diretoria |
| Comissão parceiro | não | Sim/Não; "Sim" abre nome, empresa e % do parceiro e lança em Comissões |
| Local da vistoria | não | cidade/UF |
| Data do contrato | não | |
| Valor do contrato | sim | |
| Início e fim do inventário | não | |
| Data de conclusão | não | |
| Motivo (se em aberto) | não | Planejamento campo, Campo, Conciliação/Avaliação, Cliente/Saneamento, Laudo minuta, Laudo final |
| Qtde de itens no contrato | não | Custo por placa = valor ÷ itens, calculado |
| Despesas por conta de / Plaqueta por conta de | não | Cliente / Investor |
| Forma de pagamento | não | quantidade de parcelas e as datas |
| Serviços e conformidade | não | Vistoria, Inventário, Conciliação, CPC 27, CPC 46, CPC 01, Cliente recorrente |
| Endereços | não | lista de unidades, aberta por um botão |
| Responsável pelo lançamento | não | nome digitado |
| Aditivo — 30 dias | não | valor adicional, data e parcelas |

O que torna o Netlify rápido: **uma tela só, sem etapas, e o projeto já nasce com os dados comerciais**. O que ele não tem: empresa cadastrada (é texto livre), validação de CNPJ, histórico, permissões, versões de contrato.

## 2. Como é no GAI hoje

Página própria (`/app/projects/new`) com assistente de **4 etapas**; a edição usa o mesmo assistente:

1. **Geral:** organização (só administrador da plataforma), empresa contratante, nome, código, tipo, descrição.
2. **Planejamento:** início e término previstos, responsável pelo projeto, responsável pelo planejamento, observações de planejamento.
3. **Estrutura:** **nenhum campo**, só quatro cartões explicando que unidades, equipe, preparação e parâmetros ficam em outras telas.
4. **Revisão:** repete o que foi digitado antes de salvar.

Depois de salvar, uma tela "Projeto criado" com links. Os dados comerciais do Netlify ficam **no contrato do projeto** (aba Contratos), que é cadastrado à parte: número, data, início e fim, valor, moeda, tipo de contratação, segmento, origem, recorrente, despesas e plaquetas por conta de, forma de pagamento, serviços, estimativa de bens e escopo. Endereços ficam nas unidades da empresa (Resumo do projeto), comissão em Comissões, aditivo nos aditivos do contrato, conclusão no ciclo de vida do projeto.

Para chegar ao mesmo ponto de um "Salvar" do Netlify, hoje são: 4 etapas do projeto, abrir o projeto, ir em Contratos e preencher o contrato.

## 3. Proposta

### 3.1 Formulário do projeto: uma tela, sem etapas

- Uma única tela (na criação e na edição), em seções, com Cancelar e Salvar sempre visíveis. Sai o assistente, sai a etapa "Estrutura" (só texto) e sai a "Revisão".
- **Essencial, sempre à vista:** Empresa contratante, Nome do projeto, Tipo, Início e término previstos, Responsável pelo projeto.
- **"Mais detalhes", recolhido:** Código, Descrição, Responsável pelo planejamento, Observações de planejamento.
- Mantidos: as mesmas validações (zod e servidor), o aviso "Descartar alterações?" ao sair com algo digitado, o histórico e as permissões.
- A edição abre na própria lista, numa janela lateral, como o modal do Netlify; a criação também pode abrir assim, a partir do "+ Novo projeto".
- Depois de salvar: fecha e mostra um aviso com "Abrir projeto", sem a tela intermediária "Projeto criado".

### 3.2 Contrato no mesmo formulário (só na criação)

Uma seção opcional **"Dados comerciais"** no mesmo formulário, que cria o contrato junto com o projeto. Campos, na ordem do Netlify: Data do contrato, Valor, Segmento, Origem, Serviços (inclui os CPC e "Cliente recorrente"), Estimativa de bens (com o custo por item calculado), Despesas e Plaquetas por conta de, Forma de pagamento. Número do contrato sugerido a partir do código do projeto, editável.

- O projeto e o contrato são gravados numa única chamada ao servidor, numa transação: ou os dois, ou nenhum.
- Na edição, a seção mostra o resumo do contrato com o link "Editar no contrato", porque o contrato tem versões, aditivos e situação próprios.
- Quem não tem permissão de criar contrato não vê a seção.

### 3.3 O que fica fora do formulário (de propósito)

| Do Netlify | No GAI | Motivo |
|---|---|---|
| Ano | sai da data do contrato | evita dado repetido |
| UF, Local da vistoria, Endereços | unidades da empresa (Resumo) | já existe com cadastro e auditoria |
| Comissão parceiro | Comissões | tem parceiros, % e pagamento próprios |
| Aditivo | aditivos do contrato | versões e valor vigente |
| Data de conclusão, Motivo em aberto | ciclo de vida do projeto | situação controlada pelo sistema |
| Responsável pelo lançamento | usuário logado | registrado sozinho no histórico |

## 4. Decisões

1. **Uma tela só** no lugar do assistente de 4 etapas (recomendado).
2. **Dados comerciais no mesmo formulário**, criando o contrato junto (recomendado): é o que mais aproxima do "um Salvar" do Netlify. Exige uma rota nova no servidor que cria os dois na mesma transação.
3. **Abrir em janela lateral** na lista de projetos, na criação e na edição (recomendado), no lugar da página própria.
4. **Motivo (se em aberto)**: não existe no GAI. Trazer como campo do projeto, ou deixar de fora porque a situação já vem das etapas (kick-off, campo, conciliação, laudo)?

## 5. Decidido e implementado (14/12/2026)

Decisões 1 a 3 aceitas como recomendado. Decisão 4 (Motivo se em aberto) ficou de fora: a situação já vem das etapas do projeto.

- **Uma tela só** (`ProjectForm.tsx`), na criação e na edição. Sempre à vista: empresa, nome, tipo, responsável, início e término previstos. Em "Mais detalhes" (recolhido; abre sozinho quando há descrição/planejamento ou erro num desses campos): descrição, responsável pelo planejamento, observações. O código saiu do formulário depois (commit `e7cbeeb9`): é sempre gerado pelo sistema (`PRJ-` + 12 caracteres) e aparece só no Resumo. Validações, aviso "Descartar alterações?" e histórico mantidos.
- **Janela lateral na lista**: "Novo projeto" e "Editar projeto" abrem sobre o Painel Geral (`?new=1`, `?edit=<id>`). Ao salvar, fecha; a edição aberta pelo Resumo volta ao Resumo. A página `/app/projects/new` (link do menu) usa o mesmo formulário e, ao criar, abre o Resumo do projeto. Sem a tela intermediária "Projeto criado".
- **Dados comerciais na criação** (botão "Adicionar dados comerciais", só para quem lê e edita contratos): data do contrato, valor, segmento, origem (lista dos parâmetros financeiros), quantidade estimada de itens com o valor por item calculado, número do contrato (vazio = código do projeto), despesas e plaquetas por conta de, serviços e conformidade (Vistoria, Inventário, Conciliação, CPC 27, CPC 46, CPC 01), cliente recorrente e forma de pagamento.
- **Servidor**: rota `POST /projects/with-contract` (permissões de criar projeto e de editar contrato) cria projeto e contrato na mesma transação; se o contrato for recusado, o projeto não é gravado. A vigência do contrato segue as datas previstas do projeto; o contrato nasce **ativo** quando tem data, vigência e valor, senão **rascunho**.
- Na edição, o formulário mostra o link "Abrir contratos do projeto".
