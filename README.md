# 💍 Site de casamento com RSVP e lista de presentes

> Projeto de demonstração. Os nomes (Marina & Thiago), datas, local, fotos e contatos são **fictícios**.

Aplicação em português feita com Node.js 24 e SQLite. Não precisa instalar pacotes com npm. Os dados ficam no servidor, então a confirmação que um convidado faz no celular aparece na hora no painel dos noivos.

## Testar no computador

No Windows, dê dois cliques em **ABRIR-CASAMENTO.cmd**. Ele inicia a demonstração e abre o navegador. Mantenha a janela aberta. Para iniciar manualmente:

```powershell
npm run demo
```

| Área | Acesso na demonstração |
| --- | --- |
| Convidado (4 vagas) | código `MARINA27` ou <http://127.0.0.1:8788/?convite=MARINA27> |
| Convidado (1 vaga) | código `THIAGO27` |
| Convidado (2 vagas) | código `CONVIDADO27` |
| Painel dos noivos | `/?area=noivos` · marina@demo.test · MarinaDemo2027! |
| Administração | `/?area=admin` · admin@demo.test · AdminDemo2027! |

Cada navegador mantém uma sessão por vez. Use uma janela anônima para testar convidado e noivos ao mesmo tempo. A demonstração usa um banco separado (`data/demo.sqlite`) e não cobra nada: o pagamento é simulado. Para recomeçar a demonstração do zero, feche o servidor e apague `data/demo.sqlite`.

Para rodar os testes automatizados: `npm test`.

## Modo apresentação (para mostrar ao casal)

Em **Administração** (`/?area=admin`), clique em **Ligar modo apresentação**. O site passa a mostrar 12 convites com confirmações, 7 presentes recebidos com recados e 5 recados no mural, todos fictícios, e os pagamentos ficam simulados. Para navegar como convidado, use o código **MARINA27**. O painel dos noivos mostra tudo preenchido, inclusive os botões de WhatsApp.

Para encerrar, use **Encerrar apresentação e apagar dados fictícios**. Isso apaga os convites, pedidos e recados fictícios e os presentes feitos durante a apresentação. O que é real (textos, fotos, presentes da vitrine e convites criados pelos noivos) continua, e a cobrança real volta a funcionar. Os dados fictícios ficam em `seed/apresentacao.json` e podem ser editados.

## O que o site faz

**Convidados**: entram pelo QR Code do cartão (abre direto) ou digitando o código. Informam nome, WhatsApp e presença, e incluem acompanhantes até o limite de vagas do convite. O site tem as páginas Início (contagem regressiva, local, mapa, botões para salvar na agenda e resumo da presença), Nossa história, Galeria (com ampliação) e Presentes (busca, categorias, faixa de preço e ordenação).

Também há um **mural de recados** público para os convidados, a **programação** em linha do tempo, o **traje** e as **informações úteis** (estacionamento, hospedagem). Os presentes podem ter **valor livre** (o convidado escolhe) e **cotas** ("2 de 3 disponíveis"). Quando a cota acaba, o presente aparece como **Presenteado**. Ao compartilhar o link no WhatsApp, aparece uma prévia com a foto do casal e a data.

**Noivos** (`/?area=noivos`):
- **Envio pelo WhatsApp**: cada convite tem **Enviar pelo WhatsApp**, com a mensagem pronta e o link pessoal, que abre direto, sem digitar código. Quem tem pendências tem **Lembrar no WhatsApp**, e quem presenteou tem **Agradecer**. Os filtros mostram quem ainda não abriu o convite, quem tem pendência e quem já respondeu.
- **Mural de recados**: ver, ocultar ou apagar recados.
- **Convites e presença**: criar convites de 1 a 50 vagas, um por vez ou em lote (cole da planilha: `Nome;Vagas`, uma linha por convite), buscar, ver quem confirmou, abrir o WhatsApp do convidado, baixar a planilha (CSV para Excel), desativar ou excluir convites ainda não usados.
- **Cartões A4 em PDF**: 10 cartões de 90 × 50 mm por folha, com nomes do casal, nome do convite, código e QR Code individual. Imprima em tamanho real (100%).
- **Editar o site**: nomes, cor, capa, data, horário, local, mapa, história, mensagem e galeria com até 20 fotos. As fotos são reduzidas automaticamente antes do envio.
- **Vitrine de presentes**: nome, valor, categoria, descrição e foto. Presentes sem pedidos podem ser excluídos; os demais podem ser ocultados.
- **Recebimentos**: presentes confirmados, forma de pagamento, comprovante e recado de cada convidado.

**Administração** (`/?area=admin`): situação da InfinitePay, link de teste, rodapé "Quer um site assim?" com o seu WhatsApp e acesso dos noivos.

## Conteúdo inicial

Em um banco novo, o site já começa com o conteúdo de `seed/casal.json` e as fotos da pasta `seed/`: textos, data, local, galeria e os seis presentes de Marina e Thiago. Depois disso, tudo é editado pelo painel dos noivos. Para outro casal, troque `seed/casal.json` e as fotos antes do primeiro uso.

A data, o horário e o local que estão no `casal.json` vieram da prévia. **Confirme com os noivos e ajuste pelo painel.**

## Publicar num servidor Windows com Cloudflare Tunnel

1. Copie `casamento-servidor.zip` para o servidor e extraia em qualquer pasta.
2. Dê dois cliques em **INSTALAR-NO-SERVIDOR.cmd** e aceite a permissão de administrador. O instalador:
   - instala o Node.js 24, se faltar (pelo winget);
   - copia o site para `C:\casamento-site`;
   - pergunta o endereço do site, as senhas e a InfiniteTag, e grava o `.env` com acesso restrito aos administradores;
   - cria a tarefa "Casamento - Site", que inicia com o Windows (sem precisar de login) e se reinicia se cair;
   - cria a tarefa "Casamento - Backup diario", às 03:00, que mantém 30 cópias em `data\backups`;
   - detecta o túnel: no túnel gerenciado pelo painel, mostra a rota a criar; no túnel com `config.yml`, oferece adicionar a rota sozinho.
3. Na Cloudflare, se o túnel é gerenciado pelo painel: **Networks > Tunnels > (seu túnel) > Public Hostname > Add**, com o endereço do site, Service `HTTP` e URL `localhost:8788`.
4. Se o **Bot Fight Mode** ou o **Under Attack** estiverem ligados, crie em **Security > WAF > Custom rules** uma regra *Skip* para o caminho `/api/infinitepay`. Sem ela, a InfinitePay não consegue avisar os pagamentos.
5. Faça um teste completo pelo celular, usando o endereço publicado, antes de imprimir os cartões.

**Atualizar:** extraia o pacote novo e rode o `INSTALAR-NO-SERVIDOR.cmd` de novo. O banco e o `.env` são mantidos, e uma cópia do banco é guardada antes da atualização.
**Registros:** `C:\casamento-site\logs\servidor.log`. **Mudar configurações:** edite `C:\casamento-site\.env` (como administrador) e reinicie a tarefa "Casamento - Site" no Agendador de Tarefas. Senhas com `#` devem ficar entre aspas.

Em outras hospedagens (VPS, Railway etc.), rode `npm start` com o `.env` preenchido, atrás de um proxy HTTPS, e use `TRUST_PROXY=1`.

`ADMIN_EMAIL` e `ADMIN_PASSWORD` sempre valem: ao mudar e reiniciar, o acesso é atualizado. `BRIDE_EMAIL` e `BRIDE_PASSWORD` só criam a conta dos noivos no primeiro uso.

## InfinitePay

Em **Administração > Checkout InfinitePay**, informe a **InfiniteTag** da conta que vai receber, normalmente a dos noivos e sem o `$`, e salve. Com o site em HTTPS, a cobrança real fica ativa na hora. Durante o modo apresentação, ela fica pausada e os pagamentos são simulados.

Opcional, no `.env` do servidor:

- `INFINITEPAY_API_KEY`: a chave `inchk_...` criada em Configurações do Checkout, que faz cada link de pagamento valer uma única vez. Se usar a chave, ela precisa ser da mesma conta da InfiniteTag.
- `INFINITEPAY_HANDLE`: InfiniteTag alternativa, usada só se o painel estiver em branco.

Como funciona: o convidado escolhe o presente e escreve o recado. O servidor grava o pedido no banco e cria o link de pagamento com o valor definido no servidor. O convidado paga por Pix ou cartão na página da InfinitePay e volta ao site pelo endereço `/retorno/...`. A confirmação chega de duas formas: pelo retorno do navegador e pelo webhook `https://SEU-DOMINIO/api/infinitepay`, enviado automaticamente na criação de cada link. Como o webhook da InfinitePay não é assinado, **toda confirmação é conferida na API `payment_check`**, incluindo o valor, antes de aparecer como aprovada.

A InfinitePay não tem ambiente de testes. Em **Administração**, o botão "Gerar link de teste de R$ 1,00" valida a conta sem cobrar, desde que você não conclua o pagamento. Para testar o fluxo completo, faça um presente real de valor baixo e estorne pelo aplicativo. As taxas seguem o plano da conta. A InfinitePay não oferece estorno pela API.

Guarde as credenciais apenas no `.env` do servidor e nunca as envie em arquivos ZIP.

[Documentação do Checkout InfinitePay](https://www.infinitepay.io/checkout-documentacao)
