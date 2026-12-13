# AGENTS.md

Contexto imediato para agentes que trabalham neste repositório. Leia este arquivo; consulte `docs/architecture.md` (mecânica dos hooks/fluxos) e `docs/data-model.md` (schema do banco) quando precisar de profundidade. O comando `/context` injeta ambos, e a skill `app-context` cobre persistência/realtime/schema.

## O que é

`pedidos-abastecimento`: app mobile-first de contagem e pedidos de abastecimento por loja. Uma contagem é um pedido (`orders`) com itens (`order_items`); o usuário digita quantidades, finaliza (`Concluido`) e depois há lançamento (`Lancado`).

## Stack, scripts e validação

- React 19, TypeScript 5.6, Vite 6, Tailwind 4, `@supabase/supabase-js` (generic tipado), `@supabase/ssr`, `lucide-react`, `react-router-dom` v7 e Vitest 5. PWA via `vite-plugin-pwa` (Workbox `generateSW`) + `@vite-pwa/assets-generator`.
- Testes ficam em **`tests/`** (fora de `src/`), espelhando `src/` (`tests/lib`, `tests/hooks`, `tests/components`). Config em `vitest.config.ts`: ambiente `node` por padrão, `jsdom` por arquivo via `@vitest-environment` e `fake-indexeddb` para a fila offline.
- CI (`.github/workflows/ci.yml`): `typecheck` → `test` → `build` em push/PR.
- Sem config de ESLint (há `// eslint-disable` apenas de legado).
- Scripts: `dev` (Vite), `build` (`tsc -b && vite build`), `typecheck`/`lint` (`tsc -b --noEmit`, idênticos) e `test` (`vitest run`).
- Para rodar, `.env.local` precisa de `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` — `lib/supabase.ts` lança erro sem elas.

## Arquitetura essencial

`src/App.tsx` é o gate de autenticação; `src/components/` compõe as telas e hooks.

| Módulo | Responsabilidade |
| --- | --- |
| `src/App.tsx` | `useAuth` decide entre `LoginScreen` (anônimo) e `AppShell` (logado); consulta `profiles`, define `userRole` (`profile?.role \|\| 'gerente'`) e desloga perfil `is_active = false` |
| `src/components/AppShell.tsx` + `src/lib/sections.ts` | Shell das rotas: `TopNav` + `<Routes>` por `APP_SECTIONS` (`/orders` → `Dashboard`, `/management` → `ManagementScreen`); rota desconhecida → `/orders`; monta o `ConfirmProvider` |
| `src/components/Dashboard.tsx` | Conteúdo de `/orders`: compõe sessão/catálogo, abas internas (Contagem/Digitação/Cadastro/Comparativo), RBAC e boards |
| `src/components/ManagementScreen.tsx` | Rota `/management`: `StoreSelect` compartilhado, abas Vendas/Meta (`TabsBar`), rodapé fixo em ambas e `useStoreSelection`; abas ficam montadas após a primeira visita |
| `src/hooks/useStoreSession.ts` | Dono dos estados do pedido corrente; compõe `useDraftPersistence` (autosave) e `useRealtimeOrder` (subscription). O contrato de retorno é consumido por `Dashboard` — alterações exigem ajuste lá |
| `src/hooks/useSalesManagement.ts` | Controller de Gestão: vendedores da loja, valores, meta, data, histórico e cálculo derivado (`useMemo`); `register` grava a consolidação |
| `src/hooks/useMetaCalculator.ts` | Controller do calculador de meta: painel/histórico por loja, autosave 2000ms serializado, inputs do ciclo, lançamentos diários/bônus, indicadores, fechamentos e reset; escritas exigem rede |
| `src/lib/orders.ts`, `salesMetrics.ts`, `metaMetrics.ts` | Regras puras de pedidos, vendas e meta — sem React |
| `src/lib/offlineQueue.ts`, `localCache.ts`, `orderDraft.ts` | Fila de ações offline, espelho de leitura IndexedDB e gravação transacional do rascunho |
| `src/lib/supabase.ts` | Cliente Supabase tipado, com timeout de 10s para falhar rápido em “conectado sem internet” |
| `src/types/app.ts`, `database.ts`, `sales.ts`, `meta.ts` | Contratos de UI, banco, vendas e meta; `database.ts` é canônico para o schema |
| `tests/` | Testes unitários espelhando `src/` (`lib`, `hooks`, `components`) |

- Boards (`CountingBoard`, `DataEntryBoard`, `CatalogBoard`, `ComparisonBoard`, cards de vendas/meta) são apresentacionais: recebem props e não são donos do estado de sessão.
- Inventário completo de módulos, fluxos e invariantes: `docs/architecture.md`. Schema e semântica das tabelas: `docs/data-model.md`.

## Regras de domínio

- **Status** do pedido: `Rascunho` → `Concluido` → `Lancado` (valores exatos do banco, sem acento em “Concluido”). `locksOrder` trava a edição quando o status não é `Rascunho`; concluir navega para Digitação.
- **Autenticação/perfil**: login por username ou e-mail (`signInWithPassword`); sem `@`, o username é resolvido em `profiles`. Perfil ausente assume `gerente`; `is_active = false` é deslogado. O espelho do perfil só é usado em falha offline.
- **RBAC**: `admin` acessa todas as abas/seções e o seletor de qualquer loja; `gerente` vê Contagem e Digitação, fica preso à `store_id` do perfil e não gerencia colaboradores.
- **RLS por loja** no módulo de Gestão (`sellers`, `sales_calculations`, `sales_records`, `meta_panels`, `meta_closings`): o banco é a barreira; o filtro do cliente é conveniência. Helpers `public.is_admin()`/`public.current_user_store_id()`.
- **Cadastro de usuário**: `CollaboratorsBoard` usa `auth.signUp` (sem service_role) com `options.data`; o trigger `handle_new_user` cria o perfil e um update best-effort reconcilia. Username obrigatório; e-mail opcional (`${username}@sistema.local`). Revogação = `profiles.is_active = false`.
- **Preferência de loja**: troca manual (só `admin`) grava `pedidos:selectedStore:<userId>`; `gerente` nunca grava e fica preso ao perfil. A preferência vale para `/orders` e `/management`.
- **Preferência de aba**: a aba ativa de `/orders` é lembrada em `pedidos:tab`.
- **`itemKey`**: `` `${productId}::${variationId}` ``. Produtos sem variações usam a variação sintética (`id: ''`, `SYNTHETIC_VARIATION_ID`).
- **Variações de produto**: salvar o formulário cria/reativa vínculos; desmarcar apenas desativa (`is_available = false`), nunca deleta. Exclusão manual só na seção “Variações / Pesos”, com confirmação do app.
- **Persistência do pedido**: cada save atualiza `orders` e reescreve `order_items` (delete + insert), incluindo `is_entered_in_legacy`.
- **Sugestões e listas**: sugestões vêm de `vw_product_suggestions` por loja e recarregam ao trocar loja/nova contagem; a lista de pedidos tem no máximo 25 por loja (`updated_at desc`).
- **Digitação e resumo**: itens ordenados por PLU/SKU (`compareByEntryCode`); `buildOrderSummary` gera o texto para WhatsApp/legado; `copyTextToClipboard` tem fallback.
- **Meta**: `countedDays > 0` substitui a quantidade de lançamentos para dias restantes/meta do dia; bônus somam no total vendido sem contar como dia.

## PWA e offline

- **Service Worker**: Workbox `generateSW` com `registerType: 'prompt'`, precache do shell, `navigateFallback: '/index.html'` e `cleanupOutdatedCaches`. Só navegação e GETs de **catálogo** entram em cache (`NetworkFirst`, TTL 7d); dados sensíveis (`orders`, `order_items`, `profiles`, sugestões, relatório) nunca entram.
- **Fila de ações** (`offlineQueue`): `persist-draft`, `finish-order` e `create-order`. O replay usa o cliente Supabase vivo, na ordem de `createdAt`, e para em falha de rede. Erro permanente descarta a ação e segue.
- **Rascunho pendente**: após um persist online, o `persist-draft` enfileirado do mesmo pedido é descartado (`removeDraftForOrder`); o flush reconfirma a presença da ação (`isQueued`) antes de aplicar.
- **Espelho de leitura** (`localCache`): estratégia **servidor 1º, espelho fallback** — leituras atualizam o espelho após sucesso e só caem para ele em falha offline (`isOffline`/`isOfflineError`); erro real do banco não é mascarado.
- **Offline não é erro**: o `Dashboard` só mostra a tela de erro quando a carga falhou de verdade; sem conexão, o app segue com o banner.
- **Fora da fila**: escrita de catálogo e escritas do módulo de Gestão (vendedores, vendas e meta) exigem rede. A meta tem espelho de leitura e reenvia o autosave pendente ao reconectar.
- **Detecção de offline**: `isOfflineError` casa falha de rede por mensagem (`PostgrestError` “Failed to fetch”/“fetch failed”, `AbortError`, `TypeError`); o cliente aborta em 10s. Não restrinja a detecção a `TypeError`.

## Convenções do código

- **Sem comentários** por padrão; mensagens de UI em pt-BR. Exceção registrada: JSDoc em API pública (hook/função/componente exportado).
- **Newline final** obrigatório em todo arquivo.
- TypeScript `strict` com `noUnusedLocals`/`noUnusedParameters` — símbolo não usado quebra o build.
- Lógica pura em `lib/`; tipos de domínio em `types/`; um arquivo por hook/componente. Exceção registrada: primitivas compartilhadas em `components/ui.tsx`.
- Testes fora de `src/`, em `tests/`, espelhando a estrutura.
- Sub-hooks recebem estado/setters por parâmetro; o orquestrador é dono dos estados. Nunca chame hooks condicionalmente.
- Callbacks que só leem refs devem ser estáveis (`useCallback([])`), para não re-subscribe do channel do realtime.
- Interfaces de `types/database.ts` usam `& Record<string, unknown>` (`Recordish`) para satisfazer o generic do supabase-js.
- Re-exports de compatibilidade (ex.: `CatalogBoard` reexporta `FlashKind`) devem ser mantidos ao mover símbolos.

## Como trabalhar neste projeto

1. Leia este arquivo e, para trechos sensíveis, `docs/architecture.md`/`docs/data-model.md`.
2. Faça a menor alteração que resolva o problema, seguindo os padrões existentes.
3. Valide com `npm run typecheck`, `npm test` e `npm run build`; smoke opcional com `npm run dev`.
4. Atualize `AGENTS.md`, `docs/` e skills quando o domínio ou o comportamento mudar.
5. Se a instrução for ambígua ou a mudança for destrutiva, pergunte antes de agir.

### Não regredir

- Contrato de retorno de `useStoreSession`.
- Debounce de 700ms, guard do realtime (`saving || dirty || <1500ms`) e estratégia delete+insert dos itens.
- Ordem `createdAt` da fila offline, replay com cliente vivo e reconciliação via `refreshCurrentOrder`/`commitSyncedOrder`.
- Estratégia servidor 1º/espelho fallback e detecção de offline por mensagem.
- Persistência de cartões/abas e preferências de loja por usuário.

## Onde procurar

- **Contexto e arquitetura**: `AGENTS.md`, `docs/architecture.md` e `docs/data-model.md`.
- **Schema canônico**: `src/types/database.ts`; DDLs em `supabase/migrations/` (aplicar no Supabase antes de usar a funcionalidade).
- **Regras puras**: `src/lib/orders.ts`, `salesMetrics.ts`, `metaMetrics.ts` e `utils.ts`.
- **Persistência/offline**: `src/lib/offlineQueue.ts`, `localCache.ts`, `orderDraft.ts`, `supabase.ts` e `vite.config.ts`.
- **Sessão e autenticação**: `src/hooks/useStoreSession.ts`, `useAuth.ts`, `src/App.tsx`.
- **Status e histórico do projeto**: `PROJECT_STATUS.md`.
