# GT7 Telemetry — App Android Nativo (Expo SDK 58)

Aplicativo Android independente construído com **Expo SDK 58 (`~58.1.1`)**, **React 19**, **Three.js** e um módulo nativo em **Kotlin (`gt7-udp`)** que conecta seu smartphone ou tablet Android **diretamente ao PS4 / PS5 via Wi-Fi (UDP `33739` / `33740`)** — sem precisar deixar nenhum computador ligado.

---

## O que o App Inclui

- **Conexão UDP Direta (`modules/gt7-udp`)**: Socket `DatagramSocket` nativo em Kotlin na porta `33740`, *heartbeat* inteligente (`~` / `B` / `A`) na porta `33739`, auto-descoberta LAN por broadcast e trava Wi-Fi de baixa latência (`WIFI_MODE_FULL_LOW_LATENCY`).
- **4 Abas Completas em 60 FPS (`"use dom"` + WebGL)**:
  1. `CIRCUITO 3D` — Fita 3D com altimetria real, auto-detecção instantânea dos **78 circuitos do GT7**, troca automática de pista, tacômetro circular, volante e osciloscópio.
  2. `MOTEC` — Painel GT3 com 15 Shift Lights RGB, alerta de marcha sugerida, mapa térmico dos 4 pneus (`LOCK` / `SPIN`) e computador de combustível.
  3. `ENGENHARIA` — Setores `S1/S2/S3`, *Optimal Lap*, diagrama real das marchas (`RPM × KM/H`), FFB Clipping, TCS/ABS e *Driving Coach*.
  4. `METEOROLOGIA` — Radar Doppler 360° sobre o traçado da pista, relógio oficial do autódromo, lâmina d'água (`SLICK` / `IM` / `WET`) e calculadora de *Fuel Saving*.
- **Modo Cockpit Imersivo**: Tela bloqueada em paisagem (*landscape*), barras do Android ocultas e tela sempre acesa (`expo-keep-awake`).
- **Privacidade Streamer-Safe**: Campo de IP do PlayStation mascarado por padrão (`VER IP` / `OCULTAR`), sem exibir IPs da rede aberta no topo.

---

## Pré-requisitos

```bash
cd mobile
npm.cmd install
```

*(Em Windows PowerShell com política restrita, utilize `npm.cmd` e `npx.cmd`.)*

---

## Opção 1 — Gerar `.APK` na Nuvem (EAS Cloud Build)

Ideal se você **não** quiser instalar o Android Studio / Android SDK no computador. Os servidores do Expo compilam o código Kotlin + JavaScript e entregam um link direto para baixar o `.apk`:

```bash
cd mobile

# 1. Faça login na sua conta gratuita da Expo (apenas na primeira vez)
npx.cmd eas-cli@latest login

# 2. Gere o arquivo .APK instalável (perfil preview já configurado em eas.json)
npm.cmd run build:apk:eas
```

Ao concluir, o terminal exibirá um **link e QR Code** para baixar e instalar o `.apk` diretamente no seu celular ou tablet Android.

---

## Opção 2 — Gerar `.APK` Localmente (Android SDK / Gradle)

Ideal para compilar 100% na sua máquina caso tenha o **JDK 17+** e o **Android SDK** instalados (`ANDROID_HOME` configurado):

```bash
cd mobile

# 1. Gera a pasta nativa android/ vinculando o módulo Kotlin gt7-udp
npm.cmd run prebuild:android

# 2. Compila e instala no celular conectado via USB (ou gera o APK de Release)
npm.cmd run build:apk:local
```

Ou para gerar apenas o arquivo `.apk` solto via Gradle após o `prebuild:android`:

```bash
cd android
.\gradlew.bat assembleRelease
```

O instalador será salvo em `mobile/android/app/build/outputs/apk/release/app-release.apk`.

---

## Como Usar no Celular / Tablet

1. Instale e abra o app **GT7 Telemetry** no Android conectado ao mesmo Wi-Fi do seu PS4 ou PS5.
2. Para testar offline sem videogame, mantenha em **DEMO**.
3. Para telemetria real, toque em **PS5 / PS4 LIVE**:
   - O app tenta localizar o PlayStation automaticamente na rede local.
   - Se o seu roteador bloquear broadcast Wi-Fi, veja o IP do console em `Configurações → Rede → Status da Conexão`, digite no campo mascarado e toque em **CONECTAR PS**.
4. Toque em **COCKPIT** para recolher a barra superior e aproveitar 100% da tela no suporte do volante.
