import {
  HttpMethod,
  type IQuidaxConfirmSwapData,
  type IQuidaxDepositData,
  type IQuidaxDepositWallet,
  type IQuidaxInstantSwapData,
  type IQuidaxInstantSwapPayload,
  type IQuidaxMarketTickerData,
  type IQuidaxPaymentAddressData,
  type IQuidaxRes,
  type IQuidaxSubAccountData,
  type IQuidaxSubAccountPayload,
  type IQuidaxValidateAddressData,
  type IQuidaxWithdrawData,
  type IQuidaxWithdrawPayload,
  type IQuidaxWithdrawalFeeData,
} from "@/common";
import { callQuidax } from "./connect.quidax";

export const quidaxSubAccount = async (payload: IQuidaxSubAccountPayload) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxSubAccountData>>(
    "/users",
    HttpMethod.POST,
    { data: payload },
  );

  if (error || !data) return { error };

  return { data: data.data.id, error: null };
};

export const quidaxFetchPaymentAddress = async (
  user_id: string,
  currency: string,
) => {
  const { data, error } = await callQuidax<
    IQuidaxRes<IQuidaxPaymentAddressData>
  >(`/users/${user_id}/wallets/${currency}/address`, HttpMethod.GET);

  if (error || !data) return { error };

  return {
    data: {
      address: data.data.address,
      reference: data.data.id,
      network: data.data.network,
      currency: data.data.currency,
    },
    error: null,
  };
};

// Creates (or returns) a payment address for a specific network, unlike
// quidaxFetchPaymentAddress which uses the wallet's default network.
export const quidaxCreatePaymentAddress = async (
  user_id: string,
  currency: string,
  network: string,
) => {
  const { data, error } = await callQuidax<
    IQuidaxRes<IQuidaxPaymentAddressData>
  >(`/users/${user_id}/wallets/${currency}/addresses`, HttpMethod.POST, {
    params: { network },
  });

  if (error || !data) return { error };

  return {
    data: {
      address: data.data.address,
      reference: data.data.id,
      network: data.data.network,
      currency: data.data.currency,
    },
    error: null,
  };
};

export const quidaxWithdraw = async (
  user_id: string,
  payload: IQuidaxWithdrawPayload,
) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxWithdrawData>>(
    `/users/${user_id}/withdraws`,
    HttpMethod.POST,
    { data: payload },
  );

  if (error || !data) return { error };

  return { data: data.data, error: null };
};

export const quidaxInstantSwap = async (
  user_id: string,
  payload: IQuidaxInstantSwapPayload,
) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxInstantSwapData>>(
    `/users/${user_id}/swap_quotation`,
    HttpMethod.POST,
    { data: payload },
  );

  if (error || !data) return { error };

  return {
    data: {
      quotationId: data?.data?.id,
      fromCurrency: data?.data?.from_currency,
      toCurrency: data?.data?.to_currency,
      fromAmount: Number(data?.data?.from_amount),
      toAmount: Number(data?.data?.to_amount),
      rate: Number(data?.data?.quoted_price),
      rateCurrency: data?.data?.quoted_currency,
      expiresAt: data?.data?.expires_at,
    },
    error: null,
  };
};

export const quidaxRefreshInstantSwap = async (
  user_id: string,
  quotation_id: string,
) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxInstantSwapData>>(
    `/users/${user_id}/swap_quotation/${quotation_id}/refresh`,
    HttpMethod.POST,
  );

  if (error || !data) return { error };

  return { data: data.data, error: null };
};

export const quidaxConfirmInstantSwap = async (
  user_id: string,
  quotation_id: string,
) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxConfirmSwapData>>(
    `/users/${user_id}/swap_quotation/${quotation_id}/confirm`,
    HttpMethod.POST,
  );

  if (error || !data) return { error };

  return { data: data.data, error: null };
};

export const quidaxFetchMarketTicker = async (currency: string) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxMarketTickerData>>(
    `/markets/tickers/${currency}`,
    HttpMethod.GET,
  );

  if (error || !data) return { error };

  return { data: data.data, error: null };
};

export const quidaxFetchDeposit = async (
  user_id: string,
  deposit_id: string,
) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxDepositData>>(
    `/users/${user_id}/deposits/${deposit_id}`,
    HttpMethod.GET,
  );

  if (error || !data) return { error };

  return { data: data, error: null };
};

export const quidaxGetWithdrawalFee = async (
  currency: string,
  network: string,
) => {
  const { data, error } = await callQuidax<
    IQuidaxRes<IQuidaxWithdrawalFeeData>
  >(`/fee`, HttpMethod.GET, { params: { currency, network } });

  if (error || !data) return { error };

  return { data: data.data, error: null };
};

export const getQuidaxWalletByCurrency = async (
  providerId: string,
  currency: string,
) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxDepositWallet>>(
    `/users/${providerId}/wallets/${currency}`,
    HttpMethod.GET,
  );

  if (error || !data) return { error };

  return { data: data.data, error: null };
};

export const getQuidaxUserWallets = async (
  providerId: string,
) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxDepositWallet[]>>(
    `/users/${providerId}/wallets`,
    HttpMethod.GET,
  );

  if (error || !data) return { error };

  return { data: data.data, error: null };
};

export const quidaxGetWithdrawByReference = async (
  user_id: string,
  reference: string,
) => {
  const { data, error } = await callQuidax<IQuidaxRes<IQuidaxWithdrawData>>(
    `/users/${user_id}/withdraws/reference/${reference}`,
    HttpMethod.GET,
  );

  if (error || !data) return { error };

  return { data: data.data, error: null };
};
