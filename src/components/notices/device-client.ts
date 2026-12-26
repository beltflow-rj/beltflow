"use client";

import { isInstalledApp } from "@/components/academy-app/installed-app";
import {
  deviceStatusAction,
  registerDeviceAction,
  removeDeviceAction,
  renewDeviceAction,
} from "@/features/notices/actions";
import { type ActionState, readAction, settleFormAction } from "@/lib/forms";
import { type DeviceState, deviceState, keyBytes } from "@/lib/notices/device";

// Sprint 20b — a conversa com o navegador: permissão, registro de envio e o que o servidor sabe deste aparelho.

/** Sem a chave, os avisos no celular estão desligados no servidor, e a tela não oferece o botão. */
export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";

/** O endereço deste aparelho, para desligar no Sair e para perceber que o navegador o trocou. Não identifica a pessoa. */
const ENDPOINT_KEY = "beltflow.push-endpoint";

function storage<T>(work: (store: Storage) => T): T | null {
  try {
    return work(window.localStorage);
  } catch {
    // Armazenamento bloqueado: sem ele, o aparelho vale até a sessão acabar.
    return null;
  }
}
export const rememberedEndpoint = () => storage((s) => s.getItem(ENDPOINT_KEY));
const remember = (endpoint: string) => storage((s) => s.setItem(ENDPOINT_KEY, endpoint));

/** Antes do Sair: devolve o endereço, para o servidor desligar, e desfaz o registro neste navegador. */
export function forgetDevice(): string | null {
  const endpoint = rememberedEndpoint();
  if (!endpoint) return null;
  storage((s) => s.removeItem(ENDPOINT_KEY));
  // Sem esperar: se a página sair antes, o aparelho cai do mesmo jeito, com a sessão que o ligou.
  void navigator.serviceWorker
    ?.getRegistration("/")
    .then((registration) => registration?.pushManager?.getSubscription())
    .then((subscription) => subscription?.unsubscribe())
    .catch(() => {});
  return endpoint;
}

const supported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** O script do aplicativo, pronto. `ready` espera para sempre: aqui, dez segundos. */
async function worker(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("worker")), 10_000)),
  ]);
}

const subscribe = (registration: ServiceWorkerRegistration) =>
  registration.pushManager.subscribe({
    // Todo aviso aparece na tela: sem isto, o iPhone e o Chrome recusam.
    userVisibleOnly: true,
    applicationServerKey: keyBytes(VAPID_PUBLIC_KEY),
  });

const deviceOf = (subscription: PushSubscription) => {
  const { endpoint, keys } = subscription.toJSON();
  return { endpoint, p256dh: keys?.p256dh, auth: keys?.auth };
};

/** O registro deste navegador. Se ele trocou o endereço sozinho, conta ao servidor. */
async function currentEndpoint(userId: string): Promise<string | null> {
  const registration = await worker();
  let subscription = await registration.pushManager.getSubscription();
  const before = rememberedEndpoint();
  // Sumiu sem ninguém desligar: refaz. O servidor só aceita se o endereço velho ainda estava ligado para esta pessoa.
  if (!subscription && before) subscription = await subscribe(registration).catch(() => null);
  if (!subscription) return null;
  if (before && before !== subscription.endpoint)
    await readAction(() => renewDeviceAction(userId, before, deviceOf(subscription)));
  remember(subscription.endpoint);
  return subscription.endpoint;
}

/** O que mostrar neste aparelho. Nunca pede permissão nem liga nada. */
export async function readDevice(slug: string, userId: string): Promise<DeviceState> {
  const facts = {
    userAgent: navigator.userAgent,
    installed: isInstalledApp(),
    supported: supported(),
    permission: supported() ? Notification.permission : ("default" as const),
  };
  const before = deviceState({ ...facts, registered: true });
  if (before !== "on") return before;
  try {
    const endpoint = await currentEndpoint(userId);
    const registered = endpoint
      ? await readAction(() => deviceStatusAction(slug, userId, endpoint))
      : false;
    return deviceState({ ...facts, registered });
  } catch {
    return "unknown";
  }
}

export type TurnOnResult = { device: DeviceState; reply: ActionState };

const FAILED: ActionState = {
  status: "error",
  message:
    "Não deu para ligar os avisos agora. Confira a internet, feche o aplicativo, abra e tente de novo.",
};

/** Liga este aparelho. Chame direto do toque: o iPhone só mostra a pergunta dele assim. */
export async function turnOnDevice(slug: string, userId: string): Promise<TurnOnResult> {
  const permission = await Notification.requestPermission().catch(() => "default" as const);
  if (permission === "denied") return { device: "denied", reply: { status: "idle" } };
  if (permission !== "granted")
    return {
      device: "off",
      reply: {
        status: "error",
        message: "O aparelho não recebeu a permissão. Toque em Ligar os avisos e escolha Permitir.",
      },
    };
  try {
    const registration = await worker();
    const subscription = await subscribe(registration).catch(async () => {
      // Registro antigo, feito com outra chave do servidor: desfaz e refaz.
      await (await registration.pushManager.getSubscription())?.unsubscribe();
      return subscribe(registration);
    });
    const reply = await settleFormAction(() =>
      registerDeviceAction(slug, userId, deviceOf(subscription)),
    );
    if (reply.status !== "success") return { device: "off", reply };
    remember(subscription.endpoint);
    return { device: "on", reply };
  } catch {
    return { device: "off", reply: FAILED };
  }
}

/** Desliga só nesta academia: o mesmo celular pode ter o aplicativo de outra. */
export async function turnOffDevice(slug: string, userId: string): Promise<TurnOnResult> {
  const endpoint = rememberedEndpoint();
  if (!endpoint) return { device: "off", reply: { status: "idle" } };
  const reply = await settleFormAction(() => removeDeviceAction(slug, userId, endpoint));
  return { device: reply.status === "success" ? "off" : "on", reply };
}

// ---------------------------------------------------------------- o convite do Início

const inviteKey = (slug: string) => `beltflow.notice-invite.${slug}`;
/** Quem disse "Agora não", ou desligou, não é convidado de novo neste aparelho. */
export const inviteRefused = (slug: string) => storage((s) => s.getItem(inviteKey(slug))) !== null;
export const refuseInvite = (slug: string) => storage((s) => s.setItem(inviteKey(slug), "1"));
export const allowInvite = (slug: string) => storage((s) => s.removeItem(inviteKey(slug)));
