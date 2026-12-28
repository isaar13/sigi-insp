# Cópias de segurança externas do SIGI-INSP

## Proposta para a operação

O procedimento usa Restic com um repositório S3 compatível por HTTPS. Restic cifra os dados antes do envio; credenciais do serviço e a chave do repositório ficam fora do código e fora do `.env` da aplicação. O agendamento de referência é semanal, ao domingo às 03:00, com retenção de 12 cópias semanais.

O processo inclui o dump PostgreSQL em formato custom, o volume de uploads, `.env`, `compose.yaml`, Dockerfile, dependências e migrações. A configuração pode conter segredos, mas só é incluída no snapshot cifrado. O script nunca imprime o conteúdo desses ficheiros.

Cada execução semanal também restaura o snapshot mais recente para uma pasta temporária com permissões restritas, verifica o cabeçalho do dump e pede ao PostgreSQL que valide a estrutura do arquivo. Não importa dados numa base de produção nem inicia uma cópia da aplicação. Isto é uma verificação automatizada do arquivo, não substitui o ensaio completo de recuperação exigido por SP-19.09/SP-20.05.

## Configuração

1. Instalar Docker Compose, Node.js e Restic no host autorizado.
2. Inicializar uma vez o repositório S3 compatível usando um ficheiro de chave Restic protegido. Não coloque a chave na linha de comando nem no repositório Git.
3. Criar `/etc/sigi-insp/backup.env`, propriedade de `root`, modo `0600`, com `RESTIC_REPOSITORY=s3:https://<endpoint>/<bucket>/<prefix>` e `RESTIC_PASSWORD_FILE=/etc/sigi-insp/restic-password`. Definir também as variáveis AWS exigidas pelo provedor, ou usar uma identidade de serviço do host.
4. Guardar a chave Restic num ficheiro separado, também modo `0600`; proteger o `.env` do projeto com o mesmo modo. O destino S3 deve ser privado e a identidade deve ter apenas os privilégios necessários para o repositório.
5. Editar o caminho `/opt/sigi-insp` nos ficheiros systemd para coincidir com a instalação. O serviço precisa de acesso ao Docker; esse acesso equivale a privilégio administrativo no host.
6. Instalar as unidades e executar a primeira cópia apenas após aprovação operacional:

   ```bash
   sudo install -m 0644 deploy/systemd/insp-backup.service /etc/systemd/system/
   sudo install -m 0644 deploy/systemd/insp-backup.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl start insp-backup.service
   sudo systemctl enable --now insp-backup.timer
   ```

   O serviço valida a configuração antes de iniciar. Se executar os comandos `npm run backup:*` manualmente, injete as variáveis através do mecanismo seguro aprovado no host; o script não carrega automaticamente `/etc/sigi-insp/backup.env`.

O repositório precisa de estar inicializado; o script não cria repositórios automaticamente nem aceita destinos locais ou HTTP. A configuração de destino e a chave devem ser provisionadas no servidor, nunca enviadas no chat.

## Comandos

- `npm run backup:weekly`: captura a base, uploads e configuração; envia snapshot cifrado, aplica retenção de 12 semanas e executa a verificação de restauro do arquivo.
- `npm run backup:verify`: verifica e restaura o último snapshot para diretório temporário, sem criar um novo backup.
- `npm run backup:check-config`: valida o formato do destino e as permissões do ficheiro de chave sem contactar o destino.

## Limites e operação

- Não foi configurado nem contactado qualquer bucket. A ativação requer endpoint, credenciais e aprovação operacional fora do código.
- O período de 12 semanas é a retenção de teste escolhida; a política final, RPO/RTO, monitorização do destino e proteção contra eliminação administrativa precisam de validação institucional.
- O ensaio atual valida que o snapshot foi restaurado e que o dump é legível pelo PostgreSQL; não mede o tempo total de recuperação nem restaura uploads numa aplicação ativa.
- O backup e a verificação de restauro precisam de espaço temporário suficiente para uma cópia local dos uploads e do dump; dimensionar e monitorizar o disco antes de ativar o timer.
- O ficheiro de serviço usa `/opt/sigi-insp` como exemplo e corre com acesso ao Docker. Rever o caminho e a política do host antes de o instalar.
- Em caso de falha, o processo termina com erro e mantém os snapshots anteriores; não faz limpeza local de dados da aplicação.
