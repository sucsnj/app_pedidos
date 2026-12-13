# Arquitetura — mecânica dos hooks e fluxos

Aprofundamento do `AGENTS.md`. Foco na composição de hooks, na persistência concorrente e no realtime. Antes de mexer, leia este arquivo e o `data-model.md`.

## Composição geral

```
App.tsx (gate de autenticação)
 ├─ useAuth ........... sessão Supabase (getSession/onAuthStateChange) + perfil public.profiles
 │   └─ Rende LoginScreen (anônimo) ou AppShell (logado)
 ├─ PwaUpdatePrompt ... banners "Nova versão disponível" / "Pronto para uso offline" (src/pwa.ts)

AppShell.tsx (shell das rotas)
 ├─ TopNav ............ navbar de seções (NavLink) + marca + usuário/cargo/Sair
 └─ <Routes> .......... uma rota por APP_SECTIONS (lib/sections.ts)
     ├─ /orders ....... Dashboard (abas internas de pedidos)
     └─ /management ... SectionPlaceholder ("em construção")
         └─ * ......... Navigate para DEFAULT_SECTION_PATH (/orders)

Dashboard.tsx (conteúdo autenticado — rota /orders)
 ├─ useOnline .......... conectividade (navigator.onLine) — banner offline + flush da fila
 ├─ useCatalog ......... catálogo (stores, categories, products, variations) + reload/refresh
 ├─ useFlash ........... toast (notify estável; auto-dismiss 3500ms)
 ├─ useStoreSession .... SESSÃO: dono dos estados + ações            ~460 linhas
 │   ├─ useDraftPersistence ... persistência/autosave               ~220 linhas
 │   └─ useRealtimeOrder ...... subscription Supabase                ~85 linhas
 ├─ useStoreReports .... relatório + última contagem (bumpReport)
 └─ lib/offlineQueue ... fila de ações offline (IndexedDB) — flush na transição online
```

- **Rotas** (`react-router-dom` v7): `BrowserRouter` fica em `main.tsx`; `App.tsx` continua sendo o gate de autenticação e, logado, monta `AppShell`. As seções/endpoints são **declarados** em `lib/sections.ts` (`APP_SECTIONS`: `path`, `label`, `icon`, `description`, `ready`) — a `TopNav` gera os links a partir dessa lista e o `AppShell` gera as rotas; a tela de cada seção é escolhida em `renderSection` (`/orders` → `Dashboard`; qualquer outra sem implementação → `SectionPlaceholder` "em construção"). Rota desconhecida → `Navigate` para `DEFAULT_SECTION_PATH`.
- **Deep link/offline**: `_redirects` (`/* /index.html 200`) no Netlify e `navigateFallback: '/index.html'` do SW mantêm `/orders` e `/management` funcionando ao abrir direto (inclusive offline).

- **Contrato**: `useStoreSession({ catalog, notify, onNavigate, preferredStoreId, userId, isAdmin })` retorna ~25 campos (`activeStoreId, orders, currentOrder, items, suggestions, requesterName, notes, loading, error, saving, finishing, savedAt, setRequesterName, setNotes, adjust, setQuantity, toggleEntered, selectStore, selectOrder, newCount, finishOrder, saveNow, flushDraft, refreshCurrentOrder, clearError`). `Dashboard.tsx` destrutura tudo — não mude sem ajustar ambos. Sem testes. Validação: `npm run typecheck` e `npm run build` (strict + `noUnusedLocals`/`noUnusedParameters`).

## Autenticação (`useAuth` + `App.tsx`)

- `App.tsx` é o gate: `useAuth` expõe `{ user, loading, signIn, signOut }`. Anônimo → `LoginScreen`; logado → `AppShell` (que resolve a rota).
- Sessão via `getSession` na montagem + `onAuthStateChange` (login/logout refletem na hora).
- **Perfil/role**: quando `user` existe, o próprio `App.tsx` consulta `public.profiles` (`select('*').eq('id', user.id).maybeSingle()` — falha de leitura não bloqueia o login), define `userRole = profile?.role || 'gerente'`, desloga se `is_active === false` e faz `console.log("Dados do Perfil no Supabase:", profile, "Erro:", error)` (depuração). O header exibe o nome + badge de cargo (ADMIN/GERENTE).
- `signIn` usa `signInWithPassword` e mapeia credenciais inválidas para "Email ou senha inválidos." · `signOut` chama `supabase.auth.signOut` e o header volta ao Login.
- **Login por usuário ou e-mail**: o campo "Usuário ou E-mail" aceita username (ex.: `maria_souza`) ou e-mail completo. Se não contém `@`, o `LoginScreen` resolve o e-mail real via `public.profiles` (`select('email').eq('username', <lowercase>).maybeSingle()`); sem match, mostra "Nome de usuário não encontrado.".
- **Cargos (RBAC)**: `Dashboard` (rota `/orders`) recebe `isAdmin = userRole === 'admin'`. `admin` vê todas as abas (incl. Cadastro + Comparativo) e o seletor de loja no header. `gerente` vê só Contagem e Digitação, fica com a `store_id` do perfil (o header exibe a loja sem seletor) e `Dashboard` força a aba de volta para `count` se ela cair em Cadastro/Comparativo.
- **Loja padrão**: `profile.store_id` vira `preferredStoreId` do `useStoreSession` — a loja selecionada automaticamente no carregamento.
- **Perfil offline**: `App.tsx` espelha `public.profiles` (`cacheProfile`) e, em falha de leitura offline, restaura role/loja do espelho (`readProfile`) — preserva admin/gerente e a loja sem rede.

## `useStoreSession` (orquestrador)

Dono **de todos os estados** da sessão:

- `activeStoreId`, `orders`, `currentOrder`, `items`, `suggestions`, `requesterName`, `notes`, `loading`, `error`, `finishing`. `saving`/`savedAt` vêm de `useDraftPersistence`.
- Compõe os sub-hooks passando estados/setters como parâmetro (nunca chama hooks condicionalmente).

### Carga da loja (efeito)

- Um efeito curto escolhe a loja padrão quando `activeStoreId` está vazio: preferência em `localStorage` (`pedidos:selectedStore:<userId>`, gravada só pelo `selectStore` — seletor do `admin`; validada contra o catálogo), depois `preferredStoreId` do perfil (se existir e constar no catálogo), senão a primeira loja `is_active` (ou `stores[0]`).
- Token `storeEffectToken` + flag `cancelled` evitam corrida entre trocas rápidas de loja.
- Reseta todos os estados e `savedAt` (`resetSavedAt`), carrega:
  - `orders` (máx. 25, `updated_at desc`) por `store_id`;
  - `vw_product_suggestions` (monta `SuggestionsMap` com `itemKey`);
  - se não houver pedido, **insere** um `Rascunho` vazio e o usa.
- Depois busca os `order_items` via `fetchOrderItems` (estável, `useCallback([])`) e mapeia com `mapOrderItems`.
- **Fallback offline**: as leituras (`orders`, `sugestões`, `order_items`) tentam o Supabase primeiro; se falharem por offline (`isOffline`/`isOfflineError`), caem para o espelho (`lib/localCache.ts`) e só re-lançam erro se não houver dados locais. Todas as leituras OK re-espelham o resultado.

### Reconciliar catálogo

- Efeito em `catalog.products`/`catalog.variations` remapeia os `items` para as referências atualizadas (nome/preço/etc.) sem perder quantidade.
- **Espelho de pedidos**: `updateOrderInStore` **mescla** o pedido na lista da loja (nunca sobrescreve) e cria a lista quando a loja ainda não foi espelhada; `mergeOrderRow` atualiza `updated_at`, mantendo o rótulo do header e o do dropdown alinhados.

## `useDraftPersistence` — persistência

- **Refs espelhadas**: `orderRef`, `itemsRef`, `requesterRef`, `notesRef` sincronizadas por efeitos a cada render; `savingRef`, `dirtyRef`, `lastSavedAt`, `saveTimer`, `persistChainRef`.
- **Autosave**: efeito em `[items, requesterName, notes, currentOrder?.id, loading, enqueuePersist]`; ignora se `loading` ou sem `currentOrder`; marca `dirty` e agenda **700ms** (debounce).
- **`enqueuePersist`**: encadeia no `persistChainRef` (`.then` sobre a promise anterior) — evita escrita concorrente; erros não quebram a chain.
- **`persistOrder`**: snapshot das refs → update em `orders` (requester/notes/total_items) → **delete + insert** em `order_items` (via `toOrderItemRows`, filtra `quantity > 0`) → `commitSyncedOrder`. No sucesso online, descarta o `persist-draft` enfileirado do mesmo pedido (`removeDraftForOrder`) — sem isso, o replay da fila sobrescreveria o estado mais novo. Offline (`isOffline()`), enfileira direto sem tentar a rede (sem esperar o timeout de 10 s). Erro marca `dirty`.
- **`commitSyncedOrder(synced)`**: atualiza `lastSavedAt`, limpa `dirty`, faz mesclagem de `setCurrentOrder` + `setOrders` (preservando identidade quando `orderDisplayEquals`) e marca `savedAt`. Usado por `persistOrder` e por `finishOrder`.
- **Exposto**: `saving`, `savedAt`, `enqueuePersist`, `saveNow`, `flushDraft` (grava o rascunho sem toast — usado no unmount da tela), `clearDebounce`, `markDirty`, `commitSyncedOrder`, `snapshotRefs`, `shouldSkipSync`, `resetSavedAt`.

### Identidades (crítico)

- **`shouldSkipSync`** é `useCallback([])` — só lê refs (`savingRef || dirtyRef || now-lastSavedAt < 1500`). Estável por design: se variar, o channel do realtime re-subscribe a cada render.
- `commitSyncedOrder`/`snapshotRefs`/`clearDebounce` dependem só de setters refs estáveis → estáveis.

## `useRealtimeOrder` — subscription

- Assina `channel('order:' + id)` reagindo a `order_items` (qualquer evento) e `orders` (`UPDATE`) do pedido corrente.
- `reloadFromServer(orderId)` CONSULTA o servidor e só aplica se `shouldSkipSync()` permitir (não sobrepõe salvamento/dirty/reflexo recente).
- Falhas são ignoradas (sincronização auxiliar não bloqueia o app).

## Ações

- `adjust` / `setQuantity`: resolvem via `resolveItemForCount` (produto + variação sintética) e aplicam reducers puros `adjustCountedItems`/`setCountedQuantity`. `setQuantity` trunca e não cria item com `0`.
- `toggleEntered`: alterna `isEnteredInLegacy` (mesmo `CountedItem`). O estado vai no rascunho (`persist-draft`): como o rascunho **não** é mais ignorado quando existe um `finish-order` pendente, a marcação de digitação chega ao servidor no flush.
- `finishOrder` → Promise\<boolean>: guarda `status === 'Rascunho'`; `clearDebounce` → `markDirty` → `enqueuePersist` (flush) → update `orders` para `Concluido` → `commitSyncedOrder(completed)` → notify + navega para `entry`; o `Dashboard` chama `bumpReport()` se `true`. `finishing` é estado da sessão. **Offline**: enfileira `finish-order` na `offlineQueue`, dá notify, navega para `entry` e retorna `true` (o `bumpReport` ocorre; o status no servidor é aplicado no flush).
- `newCount`: flush do rascunho se houver, insere novo `Rascunho`, limpa `items`/requester/notes/`savedAt`, navega para `count`. **Offline**: cria o pedido otimista com `newId()` (uuid do cliente) e enfileira `create-order` — só funciona quando a sessão já estava ativa; ir offline antes do primeiro login exige rede.
- `selectStore` / `selectOrder`: flush + trocam contexto; `selectOrder` recarrega os `order_items`.
- `saveNow`: flush manual imediato (mesmo debounce/chain).
- `refreshCurrentOrder`: reconcilia o pedido corrente após o flush da fila (chama `commitSyncedOrder` com o pedido vindo do servidor para limpar `dirty`/guard do realtime e atualizar `items`).

## PWA e offline

- **Service Worker** (Workbox `generateSW`, `vite-plugin-pwa`): `registerType: 'prompt'`, precache JS/CSS/icons, `cleanupOutdatedCaches` e `navigateFallback: '/index.html'` — o `NavigationRoute` do precache serve o shell em qualquer navegação (inclusive link profundo nunca visitado), então o app sobe instantâneo e funciona 100% offline; HTML e assets vêm sempre do **mesmo** precache (versão coerente). A badge "Powered by Netlify" (injetada no edge) é desativada no painel do projeto — com um service worker controlando a página, o opt-out "hide this badge" não é oferecido (o script trata a página como web app).
- **`runtimeCaching`**:
  - navegação → **NetworkFirst** (`navigation-cache`);
  - GETs cross-origin do Supabase **só de catálogo** (`stores|categories|products|product_variations`) → **NetworkFirst** + TTL 7d (`catalog-cache`);
  - dados sensíveis (`orders`, `order_items`, `profiles`, `vw_product_suggestions`, relatório) **nunca** em cache.
- **Ciclo de vida**: `src/pwa.ts` registra via `virtual:pwa-register` (`onNeedRefresh`/`onOfflineReady`) e expõe `setupPWA`/`subscribePWA`/`applyUpdate` (+ dismiss). `PwaUpdatePrompt` mostra banner "Nova versão disponível" (Atualizar → `applyUpdate` = skipWaiting + reload; Depois → dismiss) e "Pronto para uso offline".
- **Fila de ações** (`lib/offlineQueue.ts`, IndexedDB `pedidos-pwa`/store `queue`):
  - `persist-draft` → gravação do rascunho (RPC `persist_order_draft`, transação única — ver `lib/orderDraft.ts`; snapshot descartando `quantity <= 0`);
  - `finish-order` → status `Concluido`;
  - `create-order` → insert de pedido com `id` gerado pelo cliente (`newId()`).
  - Dedupe: `persist-draft` substitui o anterior do mesmo pedido; é ignorado se já existe `finish-order` do mesmo pedido; `finish-order` substitui o anterior.
  - `flushQueue(force?)` replay com o cliente supabase **vivo** (sessão fresca → evita 401 de JWT expirado), em ordem de `createdAt`, Erro de **rede ou de sessão** (401) preserva a fila e interrompe o replay; erro **permanente** (pedido removido, política violada) descarta aquela ação e segue para as próximas (`FlushResult.discarded` → aviso na tela). `force` pula o guard `isOffline()` (viabiliza retry/botão com `navigator.onLine` defasado). `isOffline`/`isOfflineError` detectam o cenário — a detecção casa falha de rede por **mensagem** (supabase-js v2 devolve `PostgrestError` "Failed to fetch"; `AbortError`), além do `TypeError`/`navigator.onLine`, e o cliente (`lib/supabase.ts`) usa fetch com **abort em 10s** para não travar em "conectado sem internet".
  - `subscribePending` emite o contador real a cada enqueue/flush → `usePendingSync` reflete pendências na UI.
  - `removeDraftForOrder(orderId)` descarta o `persist-draft` enfileirado de um pedido (chamado no sucesso do persist online) e o flush reconfirma a presença da ação na fila (`isQueued`) antes de aplicá-la — evita reaplicar um snapshot obsoleto e sobrescrever o servidor.
  - `discardPending()` limpa a fila inteira (botão "Descartar" do `SyncBanner`, com confirmação).
- **Integração**: `persistOrder` enfileira `persist-draft` quando offline (sem toast repetido); `finishOrder`/`newCount` como nas Ações. `Dashboard` (via `useOnline` + `usePendingSync` + `SyncBanner`) sincroniza em: (1) mount **após o fim da carga da sessão** e com pendência (esperar a carga garante que `refreshCurrentOrder` tenha o pedido corrente), (2) transição offline→online, (3) intervalo de 20s enquanto `online && pending > 0`, (4) botão "Sincronizar" — chamadas passam por `syncPending` (`flushQueue(true)` → toast "Alterações sincronizadas." no sucesso → `refreshCurrentOrder()`).
- **Fim de tela**: ao desmontar o `Dashboard` (troca de seção), o `flushDraft` grava o rascunho pendente sem toast — o `Dashboard` é elemento de rota e o cleanup do autosave cancelaria o debounce de 700 ms.
- **Troca de loja**: `selectStore` **aguarda** o `enqueuePersist()` da loja anterior antes de trocar (`persistOrder` aborta se o pedido corrente já tiver sido limpo pela troca).
- **Leitura offline (espelho)** (`lib/localCache.ts`, IndexedDB `pedidos-pwa` v2, store `mirror`): **catálogo**, pedidos por loja, itens por pedido (`{key, quantity, isEnteredInLegacy}`), sugestões, última contagem, relatório e perfil por usuário. Estratégia **servidor 1º, espelho fallback**: as leituras só caem para o espelho em falha offline (`isOffline`/`isOfflineError`) e re-espelham a cada sucesso. `updateOrderInStore`/`cacheCountedItems` gravam também nas escritas (online, offline/otimista e pós-flush) — abrir offline mostra o estado da última sincronização, inclusive ações ainda na fila.
- **Offline não é erro**: no `Dashboard`, a tela de erro só aparece quando a carga **falhou** (`error`/`catalogError`); offline com o espelho carregado, o app segue em uso com o banner "Sem conexão…". O catálogo tem dupla proteção: cache do SW (NetworkFirst, produção) **e** espelho no IndexedDB (funciona em dev, sem SW).
- **Fora da fila (exigem rede)**: escrita de catálogo (`CatalogBoard`/`CollaboratorsBoard`).
- **Colapso persistido**: todo card expansível grava seu estado no navegador (`localStorage`, prefixo `pedidos:card:`) via `lib/cardState.ts` — **semântica única: `true` = aberto** (o `CollapsibleCard` e o `Section` do Catálogo usam `open`; a Prancheta guarda o conjunto de ids **colapsados**). Aplicado em `/management` (`management-calculo`, `management-resultado`, `management-vendedores`, `management-historico`), Catálogo (`catalogo-lojas`, `catalogo-categorias`, `catalogo-produtos`, `catalogo-variacoes`), Colaboradores (`colaboradores-form`, `colaboradores-lista`) e categorias da Prancheta (`contagem-categorias`).

## `useStoreReports` — última contagem e relatório

- **`lastOrder`**: último pedido com `status = 'Concluido'` (1 registro, `updated_at desc`); itens mapeados via `mapOrderItems` em `LastOrderData`. Leitura OK grava `cacheLastOrder`; falha offline lê `readLastOrder` e rematerializa os itens contra o catálogo.
- **`report`** (tudo por loja; token `reportToken` + `cancelled` descartam corridas):
  - `monthOrders` — nº de pedidos com `created_at` a partir do 1º dia do mês (qualquer status);
  - `weekVariationPct` — soma de `quantity` dos últimos 7 dias × os 7 dias anteriores (janelas de `created_at`); `null` quando a anterior é 0;
  - `topProducts` — agrega `quantity` dos últimos 30 dias por `itemKey` (top 10), `label` = nome do produto + variação; `topProduct` = primeira entrada.
- Falhas são silenciosas (relatório auxiliar não bloqueia o app); em falha **offline** lê `readLastOrder`/`readReport` do espelho. `bumpReport()` força recarga; `App.tsx` o chama após `finishOrder` bem-sucedido.

## Cálculo de vendas (`/management`)

Módulo **persistido no Supabase**: vendedores e histórico ficam no banco; o cálculo é derived do formulário (sem botão de cálculo — o cálculo é automático).

- **Schema** (`supabase/migrations/20261003000100_management_sales.sql`): `sellers` (cadastro, `store_id` nullable, `is_active` para soft delete), `sales_calculations` (snapshot de cada consolidação: total, base efetiva, meta, ticket médio, nº de registros, atingimento, `top_sale` jsonb), `sales_records` (vendas por vendedor, com `percentage` e `reference_date`). Migrations seguintes: `..._sellers_store.sql` (`sellers.store_id`), `..._sellers_unique_per_store.sql` (nome único por loja e entre os ativos) e `..._management_rls.sql` (RLS por loja + auditoria). Tipos canônicos em `types/database.ts`.
- **DTOs** (`types/sales.ts`): `SalesPayload` (`customTotalBase: number | null`, `sales: SalesItemInput[]`), `SalesItemInput` (`id: string | number`, `name: string`, `value: number`), `SalesSummary`, `SalesReportItem` (`SalesItemInput` + `percentage`), `SalesMetricsResult` (`{ summary, salesReport }`), `SalesValidationError` (`status: 400`, `message`, `details`).
- **Service** (`lib/salesMetrics.ts`, puro e testado):
  - `normalizeSalesPayload(input)` — valida tipos e valores (`id` texto/número, `name` não vazio, `value` número finito `>= 0`, `customTotalBase` número `>= 0`, `sales` lista). Acumula **todos** os erros e lança `SalesPayloadError` (`status 400`, `details[]`).
  - `calculateSalesMetrics(payload)` — regras: `totalSold` = soma dos valores; `effectiveBaseTotal` = base informada se `> 0`, senão `totalSold`; `percentage` = `value / effectiveBaseTotal * 100` (**0** quando a base é 0); `averageTicket` = `totalSold / count` (**0** com lista vazia); `topSale` = maior `value` (empate mantém o **primeiro**; lista vazia → `null`); `targetAchievementPercentage` = `totalSold / base * 100` quando há base válida, senão `100` (ou `0` sem vendas).
  - `round2` — arredonda para 2 casas; `processSalesPayload` — atalho entrada → saída.
  - `buildSalesPayloadFromForm({ meta, rows })` — converte o **formulário** (meta + linhas de vendedor) no payload do contrato. O `payload` cobre **apenas as linhas válidas** (base do cálculo ao vivo) e o `error` reúne os problemas (valor não numérico, negativo, nome ausente, meta inválida). Valores aceitam vírgula, ponto, separador de milhar e moeda (`parseNumberOrNull`); campo **vazio = 0,00** (`parseAmountInput`).
- **Persistência** (`lib/salesStore.ts`): `fetchSellers` (vendedores **ativos** da loja + os globais/`store_id is null`), `createSeller`/`updateSeller` (vínculo com a loja selecionada; nome duplicado -> "Já existe um vendedor com esse nome."), `deactivateSeller` (**soft delete**: `is_active = false`, o histórico é preservado), `fetchHistory` (da loja + legados, 20 mais recentes), `fetchSalesRecords` (vendas de uma consolidação), `deleteCalculation` (exclui a consolidação — as vendas caem em cascata via `calculation_id`) e `recordSales` (grava o snapshot em `sales_calculations` com `store_id` e as vendas em `sales_records`; se as vendas falharem, o snapshot é removido).
- **Controller** (`hooks/useSalesManagement.ts`): carrega vendedores + histórico (`useEffect` com `cancelled`), `addSeller`/`renameSeller`/`bindSeller`/`removeSeller`, `loadHistory`/`removeHistory`, `setValue`/`setMeta`/`setReferenceDate`, `clearValues` e `register` (grava **sem** limpar os valores) e o **cálculo derivado** (`useMemo` sobre vendedores + valores + meta → `buildSalesPayloadFromForm` → `calculateSalesMetrics`) — instantâneo, sem botão de cálculo.
  - **Erro 400 só no registro**: enquanto o usuário digita, a tela mostra apenas o cálculo e o eco do valor por linha; o `error` (400 com detalhes) só é setado quando `register` é acionado — assim "vendedor sem valor" não assusta durante a digitação.
  - **Cálculo só com valor acima de zero**: o `result` é `null` enquanto nenhum vendedor tiver valor > 0 (campo vazio = 0,00) — o card de Resultado mostra "Informe o valor de ao menos um vendedor para ver o cálculo." e mantém as ações; "Registrar vendas" fica desabilitado (`canRegister`).
  - **Ações em dois lugares**: o par "Registrar vendas" + "Novas vendas" (`components/SalesActions.tsx`) aparece **lado a lado** à direita do seletor de loja (barra vinho, tom `dark`) e dentro de "Detalhamento por vendedor" (card branco, tom `light`) — **somente na aba Vendas**. "Registrar vendas" fica **desabilitado** quando todos os vendedores estão vazios ou em 0,00 (`canRegister`); com valor inválido ele fica ativo para o clique revelar o erro 400. "Novas vendas" habilita quando há valor digitado (limpa os campos).
  - **Histórico**: `loadHistory(entry)` busca as vendas da consolidação (`fetchSalesRecords`) e preenche o formulário (valores por vendedor, meta e data de referência); `removeHistory(id)` exclui a consolidação (cascade nas vendas) e atualiza a lista. Carregar um lançamento **não** o altera — registrar de novo cria uma nova consolidação. Cada item do histórico mostra total, **% da meta** (`target_achievement_percentage`) e o **melhor vendedor com sua %** (`percentageOf(top_sale.value, effective_base_total)` — calculada do snapshot, sem coluna extra no banco).
  - **Confirmações**: registrar **sem meta informada** (`customTotalBase` vazio/zero) abre o diálogo do app (`useConfirm`) — "Registrar mesmo assim? O cálculo usará a soma das vendas como base."; recusar cancela o registro. Exclusões (vendedor e lançamento) também pedem confirmação.
- **Seleção de loja fora da sessão** (`hooks/useStoreSelection.ts`): busca `stores` e resolve a loja selecionada — **admin** usa a preferência do navegador (`localStorage` `pedidos:selectedStore:<userId>`), **gerente** fica preso à loja do perfil; a utilitária `lib/storePreference.ts` (`readStorePreference`/`writeStorePreference`) é compartilhada pelas duas telas. Em falha **offline** da busca, cai para a preferência gravada (admin) / `preferredStoreId` do perfil (gerente), sem bloquear a tela. `resolved` indica quando a escolha está definida — até lá, o módulo de Gestão **não carrega nada** (evita ler vendedores/histórico de todas as lojas). A loja escolhida é gravada em `sales_calculations.store_id` no registro e **escopa a tela**: trocar a loja recarrega os vendedores e o histórico dela (`fetchSellers`/`fetchHistory` filtram por `store_id`, incluindo os legados `store_id is null`, que aparecem com a etiqueta "sem loja" e a ação "Vincular a esta loja"); o formulário (valores, meta, estado de registro) é **zerado** na troca.
  - **Valor em branco = 0,00**: `parseAmountInput` trata campo vazio como zero (o vendedor participou do período sem vendas) — não é mais um erro de digitação. Texto não numérico e valor negativo continuam inválidos (400).
  - **Vendedor com 0,00**: permitido (registra "sem vendas no período") — a tela **avisa** na linha do vendedor ("Sem valor informado — assumido como R$ 0,00." / "R$ 0,00 — sem vendas no período"), no card de cálculo ("N vendedor(es) com R$ 0,00") e, ao clicar em "Registrar vendas", pede **confirmação** no diálogo do app (`useConfirm`) antes de gravar.
- **Isolamento por loja (RLS)**: `sellers`, `sales_calculations` e `sales_records` têm políticas por loja — `admin` vê tudo; `gerente` só a loja do perfil (helpers `security definer` `public.is_admin()`, `public.current_user_store_id()`, `public.can_access_calculation`). O app já filtra por loja, mas **a barreira é o banco**; `sellers` guarda a auditoria (`created_by`, `updated_by`/`updated_at` via trigger). Migration `20261003000400_management_rls.sql`.
- **UI** (mesmas regras de responsivo do `/orders`): barra vinho de largura total com o **mesmo `StoreSelect`** do `/orders` (componente compartilhado) + barra de abas própria (`TabsBar`, como as do `/orders`) com **Vendas** (conteúdo) e **Meta** (calculador de meta — ver abaixo); na aba Vendas, grid de 2 colunas em `xl` — `SalesMetricsPanel` (Cálculo, `minmax(0,2fr)`) e `SalesSellersCard` (Vendedores, `minmax(0,3fr)`) **lado a lado**; abaixo deles, `SalesResultCard` e `SalesHistoryPanel` em largura total. Abaixo de `xl` tudo empilha na ordem do DOM: **Cálculo → Vendedores → Resultado → Histórico** (Vendedores logo abaixo de Cálculo).
  - Dentro dos cards, colunas progressivas: `SalesMetricsPanel` (data + meta em `sm:grid-cols-2`, largura limitada a `xl:max-w-3xl`), `SalesResultCard` (indicadores em `sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4` + detalhamento em `sm:grid-cols-2 xl:grid-cols-3`), `SalesSellersCard` (lista em `sm:grid-cols-2 xl:grid-cols-3`) e `SalesHistoryPanel` (mesma técnica; item **clicável** carrega o lançamento no formulário + lixeira exclui com o diálogo do app).
  - Listas em colunas usam **células com borda** (`rounded-xl border border-gray-200 bg-white`), **nunca** `bg-gray-100` no contêiner do grid: o fundo do contêiner apareceria nas colunas vazias da última linha (visual quebrado em telas grandes).
  - **Tracks do grid**: `1fr` equivale a `minmax(auto,1fr)` — o mínimo da coluna é o min-content dos itens, então os cards forçam a largura e o grid estoura o contêiner. Por isso o grid da página usa `xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]` e todos os itens (cards e células das listas) têm `min-w-0`.
- **Cards expansíveis**: todos os cards do `/management` usam o componente genérico `CollapsibleCard` (`components/CollapsibleCard.tsx`) — cabeçalho clicável com chevron, estado (aberto/fechado) **persistido no navegador** (`localStorage`, chave `pedidos:card:<storageKey>`; chaves de Vendas: `management-calculo`, `management-resultado`, `management-vendedores`, `management-historico`; de Meta: `management-meta-parametros`, `management-meta-lancamentos`, `management-meta-indicadores`, `management-meta-desempenho`, `management-meta-historico`), **acento de cor** (`wine`/`gold`/`sky`/`emerald`/`neutral` — faixa no topo + chip do ícone) e `revealSignal` (ao mudar: abre o card e rola suavemente até ele). O mesmo componente pode ser reutilizado nas demais telas.
- **Revelação por scroll**: `ManagementScreen` mantém contadores `reveal` — após registrar, incrementa o do Histórico (abre o card e rola até ele, já com o lançamento novo visível); após "Novas vendas", incrementa o dos Vendedores (abre e rola até os campos). Os cards têm `scroll-mt-16` para não ficarem sob a barra de abas fixa.
- **Paleta**: cada card tem um acento com significado — **wine** = valores/dinheiro (Cálculo), **gold** = meta/objetivo (Resultado), **sky** = cadastro/escopo (Vendedores), **emerald** = registros confirmados (Histórico). Nos indicadores: total/base/maior venda em wine, meta em gold, ticket médio em sky, registros em gray e **atingimento dinâmico** (emerald ≥100%, amber ≥75%, gray abaixo).
- **Confirmações**: todas usam o diálogo do app (`ConfirmProvider`/`useConfirm` em `components/ConfirmDialog.tsx`) montado no `AppShell` — nunca o `window.confirm` nativo. O diálogo aceita título, mensagem, rótulos e tom (`danger`), fecha por Escape/backdrop e resolve a escolha do usuário.
- **Rota**: `/management` → `ManagementScreen` (compõe os quatro cards + `ManagementStatusBar` + `FlashToast`). As ações de vendas aparecem **só na aba Vendas**; o rodapé fixo (`ManagementStatusBar`, equivalente ao `MobileStatusBar` do `/orders`) aparece nas abas **Vendas e Meta**, no mobile — o conteúdo usa `pb-24 sm:pb-6` e não há rodapé inline no fim da página. A aba Meta é montada na primeira visita e permanece montada (oculta) ao alternar, preservando o painel carregado. Seções ainda sem implementação continuam caindo no `SectionPlaceholder` ("em construção").
- **Limite consciente**: escritas em `/management` **exigem rede** (fora da fila offline) — leitura/escrita direta no Supabase.
- **Testes** (`tests/`, espelhando `src/`, Vitest): `tests/lib/` (regras de pedidos, texto do pedido, métricas de vendas, fila offline, espelho local, persistência de vendas, motor de meta), `tests/hooks/` (persistência/autosave, sessão de pedidos, catálogo, loja, módulo de Gestão, calculador de meta) e `tests/components/` (Dashboard offline, tela de Gestão, card colapsável, confirmação do app).

## Calculador de meta (aba Meta — /management)

Módulo **persistido no Supabase por loja**: parâmetros e lançamentos ficam em `meta_panels` (uma linha por loja); os fechamentos diários em `meta_closings` (único por `store_id`/`closing_date`). O cálculo é derivado em tempo real por `lib/metaMetrics.ts`; a leitura cai para o espelho offline e **as escritas exigem rede**.

- **Schema** (`supabase/migrations/20261003000600_meta_calculator.sql`): `meta_panels` (`store_id` PK, `monthly_goal`, `sellers`, `considered_days`, `counted_days`, `daily_revenue jsonb`, `bonus_revenue jsonb`, auditoria) e `meta_closings` (`store_id`, `closing_date`, os mesmos campos do painel, `created_at`/`updated_at`). As migrations `20261003000700_meta_counted_days.sql` (0 = usa a quantidade de lançamentos) e `20261003000800_meta_bonus_revenue.sql` adicionam `counted_days` e `bonus_revenue` (bônus não contam como dia). RLS por loja reutiliza `public.is_admin()`/`public.current_user_store_id()`; triggers de auditoria (`created_by`/`updated_by`). Tipos canônicos em `types/database.ts`.
- **Estado** (`types/meta.ts`): `MetaState` (`monthlyGoal`, `sellers`, `consideredDays`, `countedDays`, `dailyRevenue`, `bonusRevenue`) e `MetaHistoryEntry` (o mesmo + `id`/`date`/`createdAt`/`updatedAt`). Padrões: meta 0, 1 vendedor, 22 dias, 0 dias contados (automático), sem lançamentos/bônus.
- **Persistência** (`lib/metaStore.ts`): `fetchMetaPanel`/`saveMetaPanel` (upsert por `store_id`), `fetchMetaHistory`, `saveMetaClosing` (`create`/`sum`/`replace`) e `deleteMetaClosing` (cascade). Valores são normalizados via `sanitizeMetaState`/`sanitizeHistoryEntry`; o histórico é ordenado da data mais recente para a mais antiga.
- **Espelho de leitura** (`lib/localCache.ts`): `cacheMetaPanel`/`readMetaPanel` e `cacheMetaHistory`/`readMetaHistory`, por loja (IndexedDB `pedidos-pwa/mirror`). Toda leitura OK atualiza o espelho; **somente falha offline** cai para ele (erro real do banco não é mascarado).
- **Motor** (`lib/metaMetrics.ts`): `calculateMetaMetrics` deriva dias lançados/restantes, total, falta/excedente, progresso, meta diária planejada (meta ÷ dias), meta para hoje (falta ÷ dias restantes; `0` se a meta foi batida; o saldo inteiro no último dia quando não restam dias) e cotas por vendedor. `daysEntered` conta os lançamentos; `daysLogged` (e os dias restantes) usa `countedDays` quando > 0, senão `daysEntered`. Bônus (`bonusRevenue`) somam no `totalSold`/`bonusTotal` sem entrar em `daysEntered` nem em best/worst. Também calcula média/best/worst, variação de exigência (`todayGoal - plannedDailyGoal` → melhora/pressão/no ritmo), projeção (`média × dias`) e taxa de aproveitamento (dias ≥ meta diária ÷ `daysLogged`). Datas inválidas (`2026-02-31`) são rejeitadas; `parseDailyRevenueBatch` aceita colagem com quebra de linha/tab/`;`/`, ` e BRL (com milhar).
- **Controller** (`hooks/useMetaCalculator.ts`): load assíncrono **servidor 1º** (espelho em falha offline, normalizado por `sanitizeMetaState`/`sanitizeHistoryEntry`), inputs como texto (meta BRL com milhar, vendedores/dias inteiros ≥ 1, dias contados ≥ 0 com vazio = automático), deriva o `MetaState` e expõe `loading`/`saving`/`error`/`reload`. Autosave com debounce de **2000ms** (flush no unmount/troca de loja; gravações **serializadas** evitam que um snapshot antigo sobrescreva o mais novo; o pendente é **reenviado ao reconectar**). Ações: `addDailyRevenue`/`removeDailyRevenue`/`clearDailyRevenue`, `addBonusRevenue`/`removeBonusRevenue`/`clearBonusRevenue`, `saveDay(mode)` (`create`/`sum`/`replace`), `loadHistoryEntry`, `removeHistoryEntry`, `resetPanel` (preserva o histórico e só atualiza o painel após a gravação).
- **Fluxo de fechamento** (`components/MetaBoard.tsx` + `MetaHistoryCard.tsx`): data padrão = hoje; se já existe fechamento na data, o diálogo do app (`useConfirm`) encadeado decide **somar** ou **substituir**; após guardar, pergunta se limpa os lançamentos atuais. O histórico lista os dias em `<details>` expansível (resumo, lançamentos, carregar no painel e excluir). Sem export/import de JSON — o banco é a fonte de verdade.
- **UI** (mesmo layout responsivo do `/management`): grid `xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]` com Parâmetros (gold) e Lançamentos (wine) lado a lado; Indicadores (gold), Desempenho (sky) e Histórico (emerald) em largura total. Tudo em `CollapsibleCard` (`management-meta-*`) e indicadores em `MetaStatTile`. Os campos monetários (**Meta total do mês** e **Lançamento por dia**) aceitam apenas dígitos e separadores `.,` (`sanitizeAmountInput`). O card de Parâmetros exibe os **dias restantes** e tem o campo **Dias contados** ao lado de "Dias considerados" (vazio ou 0 = usa os lançamentos por dia). O card de Lançamentos tem a seção **Bônus**: valores somam no total vendido sem contar como dia (chips com exclusão individual). Sem meta definida, o card de Desempenho mostra "Sem meta definida"/"Defina a meta mensal" em vez de ritmo/taxa enganosos. Nenhum termo técnico na interface; offline avisa que a leitura está no espelho e que editar/guardar exige conexão.

## Telas — comportamentos notáveis

- **`CatalogBoard` (tab Cadastro, só `admin`)**: CRUD de lojas/categorias/produtos/variações com escrita **direta no Supabase** (fora do `useStoreSession`; sem chain/persist). Cada operação chama `refreshCatalog` (= `loadCatalog`, recarrega o catálogo) e mostra toast. Nova categoria usa `display_order = max + 1` (ou 1 se vazio); novo produto usa `max display_order` dos produtos da categoria selecionada + 1; preço/ordem via `parseNumber`. Produtos do catálogo carregam por `display_order` (depois `name`) — a contagem exibe cada categoria nessa ordem.
- **`CollaboratorsBoard` (tab Cadastro, só `admin`)**: gerencia usuários. Card "Cadastrar Novo Colaborador" usa `supabase.auth.signUp` com `options.data` (`username`/`full_name`/`store_id`/`role`) — o trigger `handle_new_user` do banco cria o perfil automaticamente; um `profiles.update().eq('id', data.user.id)` best-effort faz a reconciliação sem travar. Username é obrigatório (minúsculo, sem espaços); e-mail é opcional — se vazio, gera `${username}@sistema.local`. Antes do signUp captura a sessão do admin e, se o Supabase trocar a sessão para o novo usuário, restaura a sessão do admin via `supabase.auth.setSession` (não usa service role nem `auth.admin.*`). Lista os perfis (exceto o próprio `currentUserId`) e permite alterar `store_id`/`role` e revogar/restaurar acesso via `profiles.is_active`.
- **`CountingBoard`**: trava edição quando `orderStatus !== 'Rascunho'`. Categorias colapsáveis (cabeçalho **e** rodapé alternam o estado); busca por nome/código de produto filtrada em cada categoria. Por variação exibe "Último: N un" (do `lastOrder`), "Sugestão: N" (só com `counted === 0`; clicar aplica a quantidade sugerida via `onSetQuantity` com `stopPropagation`) e aviso "⚠️ Acima do habitual" quando `counted > lastQty * 2` (rascunho).
- **`DataEntryBoard` (Digitação)**: lista apenas itens com `quantity > 0`, ordenados por `compareByEntryCode` (PLU/SKU numérico → nome da variação); progresso "digitados/total"; botão "Copiar Resumo em Texto" usa `buildOrderSummary` + `copyTextToClipboard`.
- **`ComparisonBoard`**: unifica por `itemKey` (item só de um lado entra com 0 no outro), ordena por nome da label; mostra KPIs e top produtos do `report`.

## Regras de vigilância

- Siga o **padrão de atuação do agente** do `AGENTS.md`: atualize contextos afetados a cada alteração, não mude comportamentos do app sem autorização prévia e pergunte ante instrução ambígua.
- Não trocar o debounce (700ms), o guard (`saving || dirty || <1500ms`) nem o delete+insert dos itens sem motivo — são decisões base de concorrência.
- Ao mexer na fila offline, preserve: ordem `createdAt` no flush, replay com o cliente supabase vivo (evita 401 de JWT) e a reconciliação `refreshCurrentOrder`/`commitSyncedOrder` (limpa `dirty`/guard, senão a fila "prende" o realtime).
- Ao mexer no espelho (`localCache`), preserve a estratégia **servidor 1º, espelho fallback**: re-espelhar só após sucesso e cair para o espelho apenas em falha offline — não mascarar erros reais com dados velhos.
- Fora da fila (exigem rede): escrita de catálogo e escritas do módulo de Gestão (vendedores, vendas, meta) — a leitura de meta tem espelho offline, mas editar/guardar exige conexão.
- Manter os callbacks estáveis que só leem refs (`shouldSkipSync`) e desestruturar handles estáveis do sub-hook nos deps das ações.
- Sub-hooks novos devem receber estados/setters por parâmetro; o orquestrador segue dono dos estados.
