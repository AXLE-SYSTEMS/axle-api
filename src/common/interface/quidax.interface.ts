export interface IQuidaxSubAccountPayload {
  email: string;
  first_name: string;
  last_name: string;
}

export interface IQuidaxSubAccountData {
  id: string;
  sn: string;
  email: string;
  reference: string | null;
  first_name: string;
  last_name: string;
  display_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface IQuidaxRes<T> {
  status: string;
  message: string;
  data: T;
}

export interface IQuidaxPaymentAddressData {
  id: string;
  reference: string | null;
  currency: string;
  address: string;
  network: string;
  user: IQuidaxSubAccountData;
  destination_tag: string | null;
  total_payments: string | null;
  created_at: string;
  updated_at: string;
}

export interface IQuidaxValidateAddressData {
  currency: string;
  address: string;
  valid: boolean;
}

export interface IQuidaxWithdrawPayload {
  currency: string;
  amount: string;
  transaction_note: string;
  narration: string;
  fund_uid: string;
  reference: string;
  fund_uid2?: string;
  network?: string;
}

export interface IQuidaxRecipientDetails {
  address: string;
  destination_tag: string | null;
  name: string | null;
}

export interface IQuidaxRecipient {
  type: string;
  details: IQuidaxRecipientDetails;
}

export interface IQuidaxWallet {
  id: string;
  name: string;
  currency: string;
  balance: string;
  locked: string;
  staked: string;
  converted_balance: string;
  reference_currency: string;
  is_crypto: boolean;
  created_at: string;
  updated_at: string;
  blockchain_enabled: boolean;
  default_network: string;
  networks: string[];
  deposit_address: string | null;
  destination_tag: string | null;
  user: IQuidaxSubAccountData;
}

export interface IQuidaxWithdrawData {
  id: string;
  reference: string | null;
  type: string;
  currency: string;
  amount: string;
  fee: string;
  total: string;
  txid: string | null;
  transaction_note: string | null;
  narration: string | null;
  status: string;
  reason: string | null;
  created_at: string;
  done_at: string | null;
  recipient: IQuidaxRecipient;
  wallet: IQuidaxWallet;
  user: IQuidaxSubAccountData;
}

export interface IQuidaxInstantSwapPayload {
  from_currency: string;
  to_currency: string;
  from_amount?: number;
  to_amount?: number;
}

export interface IQuidaxInstantSwapData {
  id: string;
  from_currency: string;
  to_currency: string;
  quoted_price: string;
  quoted_currency: string;
  from_amount: string;
  to_amount: string;
  confirmed: boolean;
  expires_at: string;
  created_at: string;
  updated_at: string;
  user: IQuidaxSubAccountData;
}

export interface IQuidaxConfirmSwapData {
  id: string;
  from_currency: string;
  to_currency: string;
  from_amount: string;
  received_amount: string;
  execution_price: string;
  status: string;
  created_at: string;
  updated_at: string;
  swap_quotation: IQuidaxInstantSwapData;
  user: IQuidaxSubAccountData;
}

export interface IQuidaxTicker {
  high: string;
  vol: string;
  last: string;
  low: string;
  buy: string;
  sell: string;
  open: string;
}

export interface IQuidaxMarketTicker {
  ticker: IQuidaxTicker;
  at: number;
  market?: string;
}

export type IQuidaxMarketTickerData = Record<string, IQuidaxMarketTicker>;

export interface IQuidaxWebhook<T> {
  event: string;
  data: T;
}

export interface IQuidaxDepositWalletNetwork {
  id: string;
  name: string;
  deposits_enabled: boolean;
  withdraws_enabled: boolean;
}

export interface IQuidaxDepositWallet {
  id: string;
  name: string;
  currency: string;
  balance: string;
  locked: string;
  staked: string;
  user: IQuidaxSubAccountData;
  converted_balance: string;
  reference_currency: string;
  is_crypto: boolean;
  created_at: string;
  updated_at: string;
  blockchain_enabled: boolean;
  default_network: string;
  networks: IQuidaxDepositWalletNetwork[];
  deposit_address: string;
  destination_tag: string | null;
}

export interface IQuidaxDepositPaymentTransaction {
  status: string;
  confirmations: number;
  required_confirmations: number;
}

export interface IQuidaxDepositPaymentAddress {
  id: string;
  reference: string | null;
  currency: string;
  address: string;
  network: string;
  user: IQuidaxSubAccountData;
  destination_tag: string | null;
  total_payments: string | null;
  created_at: string;
  updated_at: string;
}

export interface IQuidaxCryptoDepositData {
  id: string;
  type: string;
  currency: string;
  amount: string;
  fee: string;
  txid: string;
  status: string;
  reason: string | null;
  created_at: string;
  done_at: string | null;
  wallet: IQuidaxDepositWallet;
  user: IQuidaxSubAccountData;
  payment_transaction: IQuidaxDepositPaymentTransaction;
  payment_address: IQuidaxDepositPaymentAddress;
}

export type IQuidaxDepositSuccessfulWebhook = IQuidaxWebhook<IQuidaxCryptoDepositData>;

export type IQuidaxDepositData = IQuidaxCryptoDepositData;

export type IQuidaxWithdrawSuccessfulWebhook = IQuidaxWebhook<IQuidaxWithdrawData>;

export type IQuidaxSwapTransactionWebhook = IQuidaxWebhook<IQuidaxConfirmSwapData>;

export interface IQuidaxWithdrawalFeeTier {
  min: number;
  max: number;
  type: string;
  value: number;
}

export interface IQuidaxWithdrawalFeeData {
  fee: IQuidaxWithdrawalFeeTier[] | number;
  type: string;
}