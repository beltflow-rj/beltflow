# Por que o servidor de teste caía sozinho (24/12/2026)

> Em testes longos no navegador, o app rodando neste computador terminava com o código 3221226505 (0xC0000409), sem mensagem, relatório nem evento do Windows. Aconteceu três vezes em 24/12/2026 (20:19, 20:37 e 20:44) e, sem o código anotado, em 23/12.

**Causa:** um defeito do **Node 24.15.0 no Windows**, corrigido na **24.16.0**. Não é do BeltFlow.

## O que acontece
A cada conexão de rede nova, a libuv 1.51.0 (a parte de rede do Node) pergunta a versão do Windows sem informar o tamanho do espaço reservado. Se sobrou ali um certo número, o Windows escreve além do fim, e a proteção de memória encerra o processo na hora.

Fontes: nodejs/node#63620, libuv/libuv#5274 e #5394. O conserto é libuv/libuv#5107, levado ao Node em nodejs/node#62561.

## Provas nesta máquina
- O `node.exe` instalado tem o trecho defeituoso; binários 24.22 e 24.24 já o trazem corrigido.
- Comparação alternada, sem app e sem banco: **19 quedas em 1.668 processos na 24.15.0, e nenhuma em 1.668 na 24.22.2**, com o mesmo código e a mesma falta de rastro.
- Duas quedas vistas com depurador pararam em `uv__tcp_connect`, com o número errado no lugar descrito acima.
- As três quedas do servidor foram logo depois de um login, quando o app abre muitas conexões de uma vez com a API local. Memória não era a causa.

## Produção
O defeito não chega lá: está num arquivo que só existe na versão do Windows, e a Vercel usa Linux. Isso descarta esta causa, não qualquer queda.

## O que fazer
Atualizar o Node deste computador, com o "pode" do fundador e sem testes rodando:

```powershell
winget install --id OpenJS.NodeJS.24 --exact --version 24.22.3
```

- Não usar `OpenJS.NodeJS.LTS`: hoje ele instala o Node 26, fora do `24.x` do projeto.
- O instalador pede permissão de administrador, e os outros programas que usam o Node precisam ser reiniciados.
- Nenhuma opção do Node evita o defeito. Até lá, `scripts/watch-server.mjs` sobe o app de novo sozinho.

**Como provar que resolveu:** `node -v` mostra 24.22.3, e a suíte do navegador, com o vigia, passa de 42 minutos somados sem nenhuma linha `TERMINOU` no registro.

## Sem prova
Não há fotografia das três quedas originais: a ligação é pela assinatura, pelo momento e pela versão do Node. A de 23/12 é provável, não provada.
