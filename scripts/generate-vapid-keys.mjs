#!/usr/bin/env node
// Sprint 20b — cria as chaves dos avisos no celular (VAPID) e os dois segredos do envio. Nada é gravado: copie da tela.
//
//   node scripts/generate-vapid-keys.mjs
//
// Rode no seu terminal, e nunca num chat de IA. Onde pôr: nas variáveis da Vercel, ambiente Production, e o
// NOTICE_DISPATCH_SECRET também no Vault do Supabase (docs/CLOUD_RUNBOOK.md, seção 6b). Nunca no repositório.
// Trocar o par VAPID desliga todos os aparelhos: cada pessoa teria de permitir de novo. Guarde num cofre de senhas.
import { createECDH, randomBytes } from "node:crypto";

const pair = createECDH("prime256v1");
pair.generateKeys();
// A chave privada com zeros à esquerda sai mais curta: completa os 32 bytes.
const secret = Buffer.concat([Buffer.alloc(32), pair.getPrivateKey()]).subarray(-32);

process.stdout.write(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${pair.getPublicKey("base64url")}
VAPID_PRIVATE_KEY=${secret.toString("base64url")}
VAPID_SUBJECT=mailto:troque-pelo-email-de-contato
NOTICE_DISPATCH_SECRET=${randomBytes(32).toString("hex")}
NOTICE_LINK_SECRET=${randomBytes(32).toString("hex")}
`);
