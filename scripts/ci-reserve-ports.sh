#!/usr/bin/env bash
# Só no GitHub, antes de subir o Supabase local. As portas dele (55320 a 55329) ficam na faixa que o Linux sorteia para as
# conexões de saída, e às vezes o banco não subia: "failed to bind host port 0.0.0.0:55322/tcp: address already in use"
# (PRs #88, #92 e #96). Reservar impede as conexões novas, mas não solta a que já existia, como a do próprio agente do
# GitHub: por isso espera ela fechar e, se não fechar, a encerra (quem a abriu abre outra).
set -uo pipefail

sudo sysctl -w net.ipv4.ip_local_reserved_ports=55320-55329
holders() { sudo ss -Htanp '( sport >= :55320 and sport <= :55329 )'; }
# Um filtro que o ss não entendesse sairia vazio, como se estivesse tudo livre.
holders > /dev/null || { echo "O ss não aceitou o filtro: seguindo sem conferir."; exit 0; }

for _ in $(seq 20); do
  [ -z "$(holders)" ] && echo "Portas 55320 a 55329 livres." && exit 0
  echo "Ainda em uso:" && holders
  sleep 3
done
echo "Não soltou em 1 minuto: encerrando a conexão."
sudo ss -K '( sport >= :55320 and sport <= :55329 )' || true
sleep 2
holders
exit 0
