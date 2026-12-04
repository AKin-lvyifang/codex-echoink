import type { AccountService } from "../../membership/account-service";
import { xiaoechoDesktopModelName, xiaoechoTypicalPointsLabel } from "../../membership/xiaoecho-points";
import type { ApiProviderConfig, ApiProviderModelConfig } from "../../settings/settings";
import { isMobileXiaoecho } from "../../mobile/settings";

export function mobileModelName(provider: ApiProviderConfig, model: ApiProviderModelConfig): string {
  return xiaoechoDesktopModelName(provider.providerId ?? "", model) || model.id;
}

export function mobileModelPrice(provider: ApiProviderConfig, model: ApiProviderModelConfig, language: string): string | undefined {
  return isMobileXiaoecho(provider) ? xiaoechoTypicalPointsLabel(model, language) : undefined;
}

export function mobileXiaoechoBalance(account?: AccountService): string | undefined {
  return account?.read().identity ? account.entitlements()?.points.balance : undefined;
}

export function showMobileProviderModels(provider: ApiProviderConfig, account?: AccountService): boolean {
  return !isMobileXiaoecho(provider) || !!account?.read().identity;
}
