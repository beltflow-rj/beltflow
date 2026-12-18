# Imagem, ícones, grafismo e movimento
- **Fotografia:** treino real, luz natural, preto e branco com contraste (mãos amarrando a faixa, o mestre ensinando, a turma no fim do treino). Sem banco de imagens genérico, sem pose de luta e sem pessoas geradas por IA. Foto de aluno menor só com autorização do responsável.
- **Ícones:** Lucide, grid de 24 px, traço de 2 px, pontas arredondadas, cor herdada do texto (`currentColor`). Ícone sem texto leva rótulo acessível. Decorativo leva `aria-hidden`.
- **Grafismo:** a "linha de fluxo" (`brand/logo/beltflow-grafismo-*.svg`), o arco do "fl" repetido num traço só. Use em fundos, capas e na faixa inferior de telas de marca, sem competir com o texto.
- **Movimento:** 120 ms em respostas, 220 ms em transições, 480 ms no único momento de marca (a linha de fluxo se desenhando). Curva `cubic-bezier(0.2, 0.8, 0.2, 1)`. Sempre respeite `prefers-reduced-motion`. Nada de "fade up" em todas as seções.
