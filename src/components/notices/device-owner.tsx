"use client";

import { useEffect } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { settleDeviceAction } from "@/features/notices/actions";

import { rememberedEndpoint, settledFor } from "./device-memory";

/**
 * Este aparelho é de quem abriu o app agora: se outra conta tinha ligado os avisos nele e não tocou em "Sair", eles param.
 * Uma vez por conta em cada abertura, e só em aparelho com avisos já ligados alguma vez. Não liga nada.
 */
export function DeviceOwner() {
  const userId = useOpenedBy();
  useEffect(() => {
    const endpoint = rememberedEndpoint();
    if (!endpoint || !userId || !settledFor(userId)) return;
    void settleDeviceAction(userId, endpoint).catch(() => {});
  }, [userId]);
  return null;
}
