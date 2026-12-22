# NetMonitor

[![testes](https://github.com/HugoKaua/NetMonitor/actions/workflows/testes.yml/badge.svg)](https://github.com/HugoKaua/NetMonitor/actions/workflows/testes.yml)

Monitoramento de rede em tempo real: verifica roteadores, switches, servidores, câmeras e impressoras por **ping, TCP e SNMP**, registra quedas e mostra tudo num painel que se atualiza sozinho.

**▶ [Abrir a demonstração](https://hugokaua.github.io/NetMonitor/)** (rede simulada no navegador, sem instalar nada)

![Painel do NetMonitor](docs/painel.png)

Cada local é um equipamento do rack e cada dispositivo é uma porta: com cabo e LED verde quando responde, amarelo quando está lento, sem cabo e vermelho quando caiu.

## O que faz

- **Disponibilidade** por ping, porta TCP ou SNMP, com intervalo próprio para cada dispositivo
- **Queda só depois de 3 falhas seguidas**, para uma perda isolada não virar alarme
- **SNMP v2c**: tráfego da interface, tempo ligado e nível de toner de impressoras
- **Tempo real** por WebSocket, com reconexão automática
- **Linha do tempo** com as quedas das últimas 24 horas
- **Histórico** de 1 hora a 30 dias, com latência, tráfego e disponibilidade
- **Avisos** de queda e retorno por webhook (Discord, por exemplo)
- **Busca na rede** para encontrar dispositivos ligados numa faixa de IPs
- Tema claro e escuro, uso no celular e pelo teclado

![Detalhe de um dispositivo](docs/dispositivo.png)

## Como rodar

### Com Docker

```bash
git clone https://github.com/HugoKaua/NetMonitor.git
cd NetMonitor
cp .env.example .env      # defina a senha
docker compose up --build
```

Abra http://localhost:8000 e entre com `admin` e a senha que você definiu. O `.env.example` vem com a rede simulada ligada. Para monitorar equipamentos de verdade, use `NETMONITOR_DEMO=0`; os dados simulados ficam no volume, então comece com um limpo (`docker compose down -v`).

### Sem Docker

Precisa de Python 3.11+ e Node 22+.

```bash
# terminal 1: API em http://localhost:8000
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
uvicorn netmonitor.main:app      # sem senha definida, uma aparece neste terminal

# terminal 2: painel em http://localhost:5173
cd frontend
npm install
npm run dev
```

Para usar a rede simulada, defina `NETMONITOR_DEMO=1` antes de subir a API. No Windows, não use `--reload`: esse modo do uvicorn impede a API de executar o ping.

A documentação interativa da API fica em http://localhost:8000/docs.

## Como funciona

```mermaid
flowchart LR
  D[Dispositivos] -- ping, TCP, SNMP --> P[Verificações]
  P --> M[Monitor: agenda e estado]
  M --> B[(SQLite)]
  M --> H[Hub de eventos]
  M -- queda e retorno --> W[Webhook]
  H -- WebSocket --> R[Painel React]
  B --> A[API FastAPI]
  A -- REST --> R
```

O painel carrega o estado atual pela API e, daí em diante, recebe só o que muda pelo WebSocket. As decisões por trás disso estão em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

| Parte | Tecnologia |
|---|---|
| API e coleta | Python, FastAPI, asyncio, SQLAlchemy, pysnmp |
| Painel | React, TypeScript, Vite, gráficos em SVG próprio |
| Dados | SQLite |
| Entrega | Docker, GitHub Actions |

## Segurança

- Sem senha padrão: se nenhuma for definida, uma aleatória é criada a cada execução
- Sessão em cookie `HttpOnly` e `SameSite=Strict`; login trava após 5 erros em 5 minutos
- A community SNMP nunca é devolvida pela API, e o SNMP só faz leitura
- Endereços são validados para não virarem opções do comando `ping`
- A busca aceita apenas redes privadas de até 256 endereços

## Testes

```bash
cd backend && pytest       # inclui um agente SNMP real, em UDP local
cd frontend && npm test
```

## Limites conhecidos

- Um único usuário administrador
- SNMP v2c, que trafega a community sem criptografia: use em rede de gerência. SNMPv3 é o próximo passo
- A community fica em texto simples no banco, então proteja o arquivo
- Feito para uma instância só; várias em paralelo precisariam de um agendador e um hub compartilhados
- Sem migrações de banco: mudanças nas tabelas exigem recriá-lo

Use apenas em redes que você tem permissão para monitorar.

## Licença

MIT
