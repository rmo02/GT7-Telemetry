# Guia de Contribuição

Obrigado pelo interesse em contribuir com o **GT7 Telemetry**!

## Fluxo de Trabalho (Branch `master` Protegida)
Pushes diretos para a branch `master` são bloqueados por segurança. Para colaborar:

1. Faça um **Fork** deste repositório.
2. Crie uma branch descritiva a partir da `master`:
   ```bash
   git checkout -b feat/minha-melhoria
   ```
3. Rode os testes e valide a build localmente antes de enviar:
   ```bash
   npm run test:crypto
   npm run build
   ```
4. Abra um **Pull Request** detalhando claramente o que foi alterado.

## Diretrizes de Segurança para PRs
- Mantenha a árvore de dependências enxuta (evite adicionar pacotes externos sem alinhamento prévio).
- Nunca inclua arquivos de configuração pessoal (`gt7.config.json`) ou endereços IP reais em commits ou capturas de tela.
- Todos os PRs passam obrigatoriamente pelo workflow **Security & Build CI** e por revisão manual do mantenedor (`@rmo02`).
