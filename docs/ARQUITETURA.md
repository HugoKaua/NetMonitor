# Arquitetura e decisões

Este documento explica o que cada parte faz e por que foi feita assim.

## Caminho de uma verificação

1. `monitor.py`: o laço `_loop` acorda a cada segundo e vê quais dispositivos venceram o intervalo.
2. Cada verificação roda em uma tarefa própria. Um semáforo limita quantas acontecem ao mesmo tempo.
3. `probes.py`: executa ping, TCP ou SNMP e devolve um `Result` (deu certo, latência, erro).
4. `state.py`: `LiveState.apply` decide se o dispositivo caiu, voltou ou está lento.
5. `monitor.py`: grava a amostra e, se houve transição, abre ou fecha o incidente.
6. `hub.py`: entrega o evento a cada painel conectado.

## Decisões

### Por que asyncio?
Verificar uma rede é quase só esperar resposta. Com asyncio, um processo espera por dezenas de dispositivos ao mesmo tempo sem uma thread para cada um. O acesso ao banco é síncrono, então vai para uma thread com `asyncio.to_thread` e não trava as outras verificações.

### Por que as regras de estado ficam separadas?
`state.py` não conhece banco, rede nem relógio: recebe um resultado e devolve uma transição. Dá para testar "caiu na terceira falha" em milissegundos, sem simular nada.

### Por que 3 falhas para cair e 1 sucesso para voltar?
Perder um pacote é comum, principalmente em Wi-Fi. Exigir 3 falhas evita alarme falso, ao custo de demorar 3 intervalos para avisar. O incidente começa no horário da **primeira** falha, para a duração ficar correta. Um único sucesso já prova que o dispositivo responde.

### Como o tráfego é calculado?
O equipamento só informa um contador total de bytes. A taxa é a diferença entre duas leituras, vezes 8, dividida pelos segundos entre elas. São usados os contadores de 64 bits (`ifHCInOctets`), porque o de 32 bits dá a volta em cerca de 34 segundos a 1 Gb/s. Se o valor diminui, o equipamento reiniciou e a leitura é descartada, para não gerar um pico falso.

### Por que WebSocket e REST juntos?
REST responde "como está agora" e WebSocket diz "o que mudou". Quando a conexão cai, o painel recarrega tudo pela API ao voltar, então não importa quantos eventos perdeu.

Cada painel tem uma fila limitada. Se um navegador ficar lento, ele perde os eventos mais antigos, sem atrasar a coleta nem os outros painéis.

### Por que SQLite?
É uma instância só, com um processo gravando. SQLite dá conta e dispensa administrar outro serviço. O modo WAL deixa o painel ler enquanto a coleta grava. Com várias instâncias, a escolha seria PostgreSQL.

### Por que horário em segundos Unix?
O histórico agrupa amostras em blocos (15 minutos no gráfico de 24 horas). Com inteiros, o bloco é `ts // 900 * 900`, uma conta que o banco faz sozinho. O navegador converte para o fuso de quem está olhando.

### Por que cookie e não token no localStorage?
Um script malicioso consegue ler o `localStorage`, mas não um cookie `HttpOnly`. O cookie também vai sozinho na abertura do WebSocket, que não permite cabeçalhos próprios no navegador. `SameSite=Strict` impede que outro site use a sessão, e a origem do WebSocket é conferida no servidor.

### Como a demonstração funciona sem servidor?
O painel depende de uma interface, `Api` (em `types.ts`), com duas implementações: `api.ts` fala com o servidor e `demoApi.ts` simula uma rede no navegador. As telas não sabem qual está em uso.

## O que eu faria a seguir

1. SNMPv3, com autenticação e criptografia
2. Migrações de banco com Alembic
3. Usuários com permissão só de leitura
4. Alerta de toner baixo pelo webhook
