# Política de Segurança (Security Policy)

## Arquitetura e Privacidade Local
O **GT7 Telemetry** processa toda a telemetria localmente na sua rede privada (UDP `33739` / `33740` → WebSocket local):
- **Nenhum endereço IP local** é exibido abertamente na tela principal (o IP do console permanece mascarado por padrão e o arquivo local `gt7.config.json` é ignorado pelo Git).
- **Nenhuma telemetria ou dado de rede** é enviado para servidores externos.

## Proteção contra Código Malicioso e Supply-Chain
- A branch principal (`master`) é protegida por revisão obrigatória de **Code Owners** (`.github/CODEOWNERS`) e verificações contínuas de integridade (`.github/workflows/ci.yml`).
- Todas as dependências em Pull Requests são instaladas no CI com `--ignore-scripts` e auditadas via `npm audit` e **Dependabot**.
- PRs que introduzam binários opacos, ofuscação de código, conexões externas não documentadas ou pacotes desnecessários serão rejeitados.

## Reportando Vulnerabilidades
Caso encontre qualquer falha de segurança, **não abra uma Issue pública**. Entre em contato diretamente com o mantenedor ([@rmo02](https://github.com/rmo02)) via *GitHub Private Vulnerability Reporting* na aba **Security** deste repositório.
