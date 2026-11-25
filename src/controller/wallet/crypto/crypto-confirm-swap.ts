import {
  ActivityEnum,
  AppError,
  bvnCheck,
  computeSwapBreakdown,
  creditWallet,
  cryptoConfirmSwapSchema,
  cryptoWalletCheck,
  currencyPrecision,
  debitWallet,
  displaySwapRate,
  FiatCurrencyEnum,
  generateRequestID,
  pinCheck,
  PurposeEnum,
  QUIDAX_MAIN_ACCOUNT,
  sendResponse,
  StatusEnum,
  SwapStage,
  TxnDesc,
  validateRequestPayload,
  VendorEnum,
  walletBalance,
  type ITransactionPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { Transaction } from "@/model";
import { quidaxConfirmInstantSwap, quidaxInstantSwap } from "@/provider";
import { resolveSwapServices } from "./crypto-swap";

/**
 * Executes a swap. Money flow:
 *
 *   1. quote with Quidax (nothing moves yet)
 *   2. debit the user's source wallet (atomic, conditional on balance)
 *   3. record a PROCESSING debit transaction — before touching the provider, so
 *      a paper trail exists whatever happens next
 *   4. confirm the quote with Quidax
 *   5. the `swap_transaction.completed` webhook (or the recovery sweep) credits
 *      the destination wallet, resuming from `meta.swapStage`
 *
 * If Quidax refuses the confirm, the debit is refunded and the transaction is
 * closed as FAILED.
 */
export const cryptoConfirmSwap = catchAsync(async (req, res) => {
  const { fromCurrency, toCurrency, fromAmount, pin } =
    await validateRequestPayload(req.body, cryptoConfirmSwapSchema);

  const user = req.user;
  if (!user) throw new AppError("User not found");

  if (fromCurrency === toCurrency) {
    throw new AppError("fromCurrency and toCurrency must be different.");
  }

  // Anything that touches the NGN wallet needs a verified user
  if (
    fromCurrency === FiatCurrencyEnum.NGN ||
    toCurrency === FiatCurrencyEnum.NGN
  ) {
    bvnCheck(user);
  }

  await pinCheck(pin, user.pin, String(user._id));
  cryptoWalletCheck(user, fromCurrency, fromAmount);
  delete req.body.pin;

  const { rateService } = await resolveSwapServices(fromCurrency, toCurrency);

  if (!user.identifier?.quidax) {
    throw new AppError(
      "Crypto account not set up. Please set up your crypto wallet first.",
    );
  }

  // 1. Quote
  const quote = await quidaxInstantSwap(QUIDAX_MAIN_ACCOUNT, {
    from_currency: fromCurrency.toLowerCase(),
    to_currency: toCurrency.toLowerCase(),
    from_amount: fromAmount,
  });

  if (quote.error || !quote.data) {
    if (quote.error?.errorData?.data?.code === "E0107") {
      throw new AppError("Nahhh… that’s way too small. Increase the amount.");
    }
    throw new AppError("Failed to get swap quotation. Please try again.");
  }

  const debitAmount = Math.abs(fromAmount);

  // Floor both amounts to the destination's precision before persisting: the
  // webhook handler and the recovery sweep both credit from these stored
  // values, so they must already match what Quidax will accept.
  const breakdown = computeSwapBreakdown(quote.data, rateService.rate);
  const creditAmount = currencyPrecision(toCurrency, breakdown.creditAmount);
  const commission = currencyPrecision(toCurrency, breakdown.commission);

  if (creditAmount <= 0) {
    throw new AppError("Nahhh… that’s way too small. Increase the amount.");
  }

  // 2. Debit (earns the stablecoin-conversion axle coins)
  const debitedUser = await debitWallet({
    userId: user._id,
    currency: fromCurrency,
    amount: debitAmount,
    service: "stablecoinConversion",
  });

  const finalBalance = walletBalance(debitedUser, fromCurrency);
  const reference = generateRequestID();

  const txnView = {
    reference,
    fromCurrency,
    toCurrency,
    fromAmount: debitAmount,
    toAmount: creditAmount,
    rate: displaySwapRate(debitAmount, creditAmount),
    date: new Date(),
  };

  const refund = () =>
    creditWallet({
      userId: user._id,
      currency: fromCurrency,
      amount: debitAmount,
      service: "stablecoinConversion",
    });

  // 3. Paper trail before the provider call
  const txnPayload: ITransactionPayload = {
    user: user._id as unknown as string,
    reference,
    amount: debitAmount,
    activity: ActivityEnum.DEBIT,
    sourceCurrency: fromCurrency,
    destinationCurrency: toCurrency,
    exchangeRate: creditAmount / debitAmount,
    description: TxnDesc.cryptoSwapDebit,
    provider: VendorEnum.QUIDAX,
    purpose: PurposeEnum.CRYPTO,
    status: StatusEnum.PROCESSING,
    settlement: 0,
    requestPayload: req.body,
    responsePayload: {},
    initialBalance: finalBalance + debitAmount,
    finalBalance,
    view: txnView,
    meta: {
      ...req.meta,
      creditAmount,
      commission,
      swapStage: SwapStage.DEBITED,
    },
  };

  let txnId: unknown;

  try {
    const txn = await Transaction.create(txnPayload);
    txnId = txn._id;
  } catch (error) {
    // Couldn't even record it — give the money back rather than lose track of it
    await refund();
    throw error;
  }

  // 4. Confirm with Quidax
  const confirm = await quidaxConfirmInstantSwap(
    QUIDAX_MAIN_ACCOUNT,
    quote.data.quotationId,
  );

  if (confirm.error || !confirm.data) {
    // Claim the close-out so a refund happens at most once
    const claimed = await Transaction.findOneAndUpdate(
      { _id: txnId, status: StatusEnum.PROCESSING },
      {
        $set: {
          status: StatusEnum.FAILED,
          responsePayload: confirm,
          "meta.swapStage": SwapStage.FAILED,
        },
      },
    );

    if (claimed) {
      const refunded = await refund();
      if (refunded) {
        await Transaction.updateOne(
          { _id: txnId },
          { $set: { finalBalance: walletBalance(refunded, fromCurrency) } },
        );
      }
    }

    throw new AppError("We couldn't complete your swap. Please try again.");
  }

  // The swap id is what the webhook and the recovery sweep find this txn by
  await Transaction.updateOne(
    { _id: txnId },
    { $set: { responsePayload: confirm } },
  );

  return sendResponse(
    res,
    200,
    `Swap of ${fromCurrency} ${fromAmount} to ${toCurrency} being processed.`,
    { ...txnView, processed: true },
  );
});
