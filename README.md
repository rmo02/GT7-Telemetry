<div align="center">

# GT7 Telemetry

**Suíte de Telemetria 60 Hz em Tempo Real, Mapa 3D com Altimetria, Painel MoTeC GT3, Engenharia de Corrida e Radar Estratégico para Gran Turismo 7 (PS4 & PS5)**

[![Security & Build CI](https://github.com/rmo02/GT7-Telemetry/actions/workflows/ci.yml/badge.svg)](https://github.com/rmo02/GT7-Telemetry/actions/workflows/ci.yml)
![Protocol](https://img.shields.io/badge/GT7_UDP-Salsa20_344B_(~)-00e5ff?style=flat-square)
![Refresh Rate](https://img.shields.io/badge/Stream-60_Hz_Real--Time-00e676?style=flat-square)
![Stack](https://img.shields.io/badge/Stack-Node.js_%7C_React_19_%7C_Three.js-38bdf8?style=flat-square)
[![License: MIT](https://img.shields.io/badge/License-MIT-ffb300?style=flat-square)](./LICENSE)

</div>

---

O **GT7 Telemetry** captura, descriptografa e processa nativamente os pacotes UDP de alta frequência (**60 pacotes por segundo**) transmitidos pelo **Gran Turismo 7** na rede local, transformando dados binários brutos do console em uma central completa de pilotagem e engenharia de pista — acessível tanto no monitor do **PC** quanto em **celulares e tablets** presos ao volante via Wi-Fi.

> **100% Local & Streamer-Safe:** Nenhum dado ou telemetria sai da sua rede local, nenhuma dependência nativa C++ é exigida, e endereços IP locais permanecem ocultos/mascarados por padrão para proteger sua privacidade em transmissões ao vivo.

---

## Visão Geral das Telas

### 1. Circuito 3D com Relevo, Auto-Detecção e Osciloscópio (`CIRCUITO 3D`)
Reconhece automaticamente a pista dentre **78 circuitos oficiais do GT7** já nos primeiros metros e reconstrói a fita 3D com altimetria real (`X, Y, Z`), colorindo zonas de **aceleração (verde)**, **velocidade plena (ciano)** e **frenagem (vermelho)**. Inclui câmera orbital livre, modo **Helicóptero**, tacômetro circular animado, ângulo real do volante e gráfico contínuo de 3 canais.

![Circuito 3D e Telemetria ao Vivo](./docs/screenshots/circuito-3d.png)

---

### 2. Painel Digital Clássico GT3 (`MOTEC`)
Inspirado nos displays **MoTeC C127** de carros GT3 reais: barra superior de **15 Shift Lights RGB** com estroboscópio de corte de giro, indicador central gigante de marcha com alerta pulsante da **Marcha Sugerida** do GT7 antes de cada curva, mapa térmico dinâmico dos 4 pneus (`FL`, `FR`, `RL`, `RR`) com detecção individual de travamento (`LOCK`) e destracionamento (`SPIN`), barras verticais de pedais e computador de combustível.

![Painel Digital MoTeC GT3](./docs/screenshots/motec.png)

---

### 3. Parede de Engenharia & Diagnóstico de Pilotagem (`ENGENHARIA`)
Análise profunda para baixar tempo de volta e acertar setup:
- **Delta em Tempo Real (metro a metro)** contra a melhor volta da sessão + parciais **Setor 1, Setor 2 e Setor 3** e cálculo de **Volta Ideal Teórica (*Optimal Lap*)**.
- **Diagrama Real do Câmbio (`RPM × KM/H`)**: Lê diretamente as relações das 8 marchas (`0x104`–`0x123`) e acoplamento de embreagem do seu carro no jogo.
- **Chassi, FFB & *Driving Coach***: Alerta de **FFB Clipping** do volante, corte percentual real de **TCS / ABS**, balanço **Subesterço vs. Sobresterço**, inclinação física do asfalto (*Banking* e rampa), estatísticas de *Trail Braking* / *Coasting* e **exportação do histórico de voltas em `.CSV`**.

![Aba Engenharia e Escalonamento de Câmbio](./docs/screenshots/engenharia.png)

---

### 4. Radar Meteorológico Doppler 360° & Estratégia de Box (`METEOROLOGIA`)
Ferramenta tática para corridas de resistência (*endurance*) com tempo e clima dinâmicos:
- **Escopo Doppler 360°** centrado sobre a silhueta exata do circuito ativo, com anéis de alcance (`15 / 30 / 50 km`), simulação tática de frentes de chuva e previsão para os próximos **12 minutos**.
- **Relógio Oficial do Autódromo + Multiplicador de Escala (`1x–30x`)** extraídos diretamente do pacote do GT7.
- **Lâmina d'Água estilo GT7 (`SLICK` | `IM 33%` | `WET 66%`)** combinada ao **Índice de Aderência Real** medido nos 4 pneus via UDP + calculadora de **Fuel Saving (*Lift & Coast*)**.

![Radar Meteorológico Doppler e Estratégia](./docs/screenshots/meteorologia.png)

---

## Arquitetura de Funcionamento

```mermaid
flowchart LR
  PS["PS4 / PS5\nGran Turismo 7"] -- "Pacotes UDP Criptografados\nPorta 33740 (60 Hz)" --> SRV["Servidor Node.js\nSalsa20 + Parser 344B"]
  SRV -- "Heartbeat '~' / 'B' / 'A'\nPorta 33739" --> PS
  SRV -- "Detecção de Carro (500+)\n& Circuito (78 Pistas)" --> SRV
  SRV -- "WebSocket JSON (60 FPS)" --> UI["Interface React 19 + Three.js\nPC / Celular / Tablet no Volante"]
```

### Destaques Técnicos
- **Descriptografia `Salsa20/20` nativa em JavaScript puro** (`server/salsa20.js`): Suporta negociação automática dos 3 formatos de pacote do GT7 — **Tipo `~` (344 bytes)**, **Tipo `B` (316 bytes)** e **Tipo `A` (296 bytes)**.
- **Troca Automática de Pista e Carro**: *Watchdog* espacial contínuo que detecta mudanças de evento/circuito sem precisar reiniciar o servidor, além de catálogo integrado com **500+ veículos oficiais do GT7**.
- **Modo Simulador 60 Hz Embutido**: Permite testar todas as abas, gráficos e animações imediatamente no PC, mesmo com o videogame desligado.
- **Pronto para Celular no Volante**: Suporte nativo à *Screen Wake Lock API* (impede que a tela do smartphone apague durante a corrida) e modo **Tela Cheia** com um toque.

---

## Como Instalar e Rodar

### Pré-requisitos
- **Node.js 20+** instalado (Windows, macOS ou Linux)
- PS4 ou PS5 conectado na mesma rede local (cabo ou Wi-Fi) para o modo ao vivo *(não é necessário ativar nenhuma opção dentro dos menus do Gran Turismo 7)*.

### Passo a Passo

```bash
# 1. Clone o repositório
git clone https://github.com/rmo02/GT7-Telemetry.git
cd GT7-Telemetry

# 2. Instale as dependências
npm install

# 3. Inicie o servidor UDP + interface em modo desenvolvimento
npm run dev
```

> **Dica para Windows PowerShell:** Caso a política de execução do PowerShell bloqueie `npm.ps1`, execute `npm.cmd install` e `npm.cmd run dev`.

Depois, abra http://localhost:5173 no navegador:
1. Para testar sem o console, mantenha a chave superior em **DEMO**.
2. Para conectar ao **PS4 / PS5**:
   - No PlayStation, veja o endereço IPv4 em `Configurações → Rede → Status da Conexão → Exibir Status`.
   - Clique em **PS5 / PS4 LIVE** no topo do painel, informe o IP do console e clique em **CONECTAR PS**.
3. Para abrir no **celular/tablet preso ao volante** via navegador, clique no botão **CONEXÃO / WI-FI** no topo para ver o endereço local da sua rede e toque em **TELA CHEIA**.

---

## App Android Nativo (`.APK` Independente — Sem PC)

Além da versão Web/Desktop, o repositório inclui em [`mobile/`](./mobile/README.md) um aplicativo nativo para **Android** construído com **Expo SDK 58 (`~58.1.1`)** e módulo nativo em **Kotlin (`gt7-udp`)** que conecta seu celular ou tablet **diretamente ao PS4 / PS5 via Wi-Fi (`UDP 33739 / 33740`)**, sem precisar deixar o computador ligado!

```bash
cd mobile
npm.cmd install

# Opção A: Gerar .APK instalável na nuvem (EAS Build — sem precisar do Android Studio)
npm.cmd run build:apk:eas

# Opção B: Gerar projeto nativo Android e compilar localmente via Android SDK / Gradle
npm.cmd run prebuild:android
npm.cmd run build:apk:local
```

Consulte o guia completo em [`mobile/README.md`](./mobile/README.md).

---

## Scripts Disponíveis

| Comando | Descrição |
| :--- | :--- |
| `npm run dev` | Inicia simultaneamente o servidor UDP/WebSocket (`3001`) e o Vite (`5173`) |
| `npm run build` | Gera o pacote otimizado de produção na pasta `dist/` |
| `npm start` | Roda o servidor unificado de produção em porta única (`3001`) |
| `npm run test:crypto` | Executa a suíte automatizada de testes criptográficos `Salsa20`, parser 344B e WebSocket |

---

## Roadmap
- [x] Descriptografia `Salsa20` compatível com pacotes estendidos de 344 bytes (`~`)
- [x] Auto-detecção de 78 circuitos do GT7 + Fita 3D com altimetria e pedais
- [x] Painel MoTeC GT3 + Parede de Engenharia (Setores, Câmbio, FFB e CSV) + Radar Doppler
- [x] Aplicativo **Android Nativo (`.APK` via Expo SDK 58 + Kotlin UDP)** com conexão direta ao PS4/PS5 sem PC
- [ ] Empacotamento **Desktop Portátil (`.exe`)** de clique único com geração automática de **QR Code** para conexão instantânea do celular
- [ ] Comparação de *Ghost Car* (volta fantasma) ao vivo sobre o mapa 3D

---

## Segurança e Contribuição

Este repositório segue práticas estritas de segurança na cadeia de suprimentos (*supply-chain*):
- A branch `master` é protegida contra *pushes* diretos e exige aprovação de **Code Owners** e validação automatizada via GitHub Actions (`npm ci --ignore-scripts` + `npm audit` + auto-teste criptográfico).
- Leia [CONTRIBUTING.md](./CONTRIBUTING.md) antes de abrir um Pull Request e [SECURITY.md](./SECURITY.md) para reportar vulnerabilidades.

---

## Licença e Aviso Legal

Distribuído sob a licença **MIT**. Veja [LICENSE](./LICENSE) para mais informações.

*Projeto independente criado por fãs de automobilismo virtual. "Gran Turismo" e "PlayStation" são marcas registradas da Sony Interactive Entertainment Inc. e Polyphony Digital Inc.*
