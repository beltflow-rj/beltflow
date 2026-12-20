# Perfil @beltflow no Instagram

Peças prontas para o fundador configurar e postar. Nada foi publicado nem alterado no Instagram.

## Foto de perfil

| Opção | Arquivo | O que é |
|---|---|---|
| **A (recomendada)** | `png/perfil/perfil-a.png` | Busto do Beltinho (pose principal) no azul tatame `#1B3A6B` |
| B | `png/perfil/perfil-b.png` | Símbolo "fl" oficial, em branco, no azul tatame (a mesma leitura do ícone do app) |
| C | `png/perfil/perfil-c.png` | Busto do Beltinho no claro do design v2 (branco ao azul bem claro) |

Prévia no círculo, a 110, 40 e 32 px, no Instagram claro e escuro: `png/perfil/previa-circulos.png`.

**Por que a A:** o laranja do Beltinho sobre o azul tatame é o maior contraste das três e continua reconhecível a 40 e a 32 px (stories, comentários, direct), onde o "fl" vira uma letra qualquer num círculo azul. O rosto dá personalidade a uma conta nova, conversa com os posts (o Beltinho está nas três capas) e o azul amarra com a marca. A B é a mais "institucional" e fica boa como alternativa quando a BeltFlow for mais conhecida, ou para o perfil do LinkedIn. A C some no Instagram claro, porque o fundo do círculo quase se confunde com o branco da tela.

## Nome do perfil (campo "Nome", até 30 caracteres)

É o campo que a busca do Instagram lê. O @ continua `beltflow`.

1. **`BeltFlow | Gestão de academia`** (29), recomendado: as palavras que o dono de academia digita.
2. `BeltFlow | Gestão de Jiu-Jitsu` (30)
3. `BeltFlow | Sistema de academia` (30)

## Bio (até 150 caracteres)

Recomendada (142 caracteres):

```
Gestão para academia de Jiu-Jitsu: chamada no celular, mensalidades e graduação aprovada pelo mestre.
Piloto chegando: mande PILOTO no direct.
```

Alternativas:

```
Menos burocracia. Mais Jiu-Jitsu.
Gestão da academia: chamada no celular, mensalidades e graduação aprovada pelo mestre.
Mande PILOTO no direct.
```
(144 caracteres)

```
Chamada, mensalidade e graduação da sua academia de Jiu-Jitsu num app só. Quem gradua é o mestre.
Piloto chegando: mande PILOTO no direct.
```
(138 caracteres)

**Categoria da conta:** "Software" ou "Produto/serviço" (conta profissional, tipo empresa).

**Link:** por enquanto, nenhum. O endereço da Vercel ainda publica só o kit de planejamento. Quando houver uma página da lista de espera ou do piloto, ponha um link só, que leve direto para ela.

## Posts fixados

Os 3 carrosséis de `LEGENDAS.md`, nesta ordem na grade: 1 apresentação, 2 a dor e a solução, 3 o Beltinho e os valores. Prévia: `png/grade-perfil.png` (computador) e `png/grade-perfil-celular.png` (390 px, como no celular).

## Destaques (stories fixados)

De quatro a seis, com o nome da pergunta que o dono de academia faz. Sugestão, na ordem:

| Destaque | O que entra |
|---|---|
| Como funciona | o tour das telas (o Post 2 em stories) |
| Chamada | a chamada no celular, passo a passo |
| Graduação | critérios, "pronto para avaliação" e o mestre aprovando |
| Mensalidades | o mês pronto: quem pagou, quem falta, o que venceu |
| Beltinho | o mascote e os valores (o Post 3) |
| Piloto | como entrar, quem já está, perguntas do direct |

Capas dos destaques: o símbolo ou um ícone Lucide em azul tatame sobre névoa, uma por destaque. Ainda não foram feitas.

## Como regerar as peças

Da raiz do repositório:

```
python -X utf8 brand/social/instagram/scripts/recortar-telas.py   # recorta as capturas reais do app
node brand/social/instagram/scripts/render.mjs                    # todos os PNGs, a prévia do círculo, a grade e as folhas
node brand/social/instagram/scripts/render.mjs post-2             # só um post
```

Cada peça é um HTML em `src/` (um por slide), com a base em `src/shared.css`: Manrope de `brand/fonts/`, logotipo de `brand/logo/` (nunca redigitado) e as poses do Beltinho de `brand/mascot/beltinho/02_PNG_Transparente/`. As capturas são do app real, v2 claro, com os dados fictícios do seed (Academia Demo e nomes "(fictício)").
