import {
  ActivityEnum,
  AppError,
  bvnCheck,
  creditWallet,
  cryptoServiceCheck,
  cryptoWalletCheck,
  cryptoWithdrawSchema,
  currencyPrecision,
  debitWallet,
  generateRequestID,
  markedUpGasFees,
  pinCheck,
  PurposeEnum,
  QUIDAX_MAIN_ACCOUNT,
  quidaxRejection,
  resolveWithdrawalFee,
  sendResponse,
  StatusEnum,
  TxnDesc,
  validateRequestPayload,
  VendorEnum,
  walletBalance,
  type ITransactionPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { Transaction } from "@/model";
import { quidaxGetWithdrawalFee, quidaxWithdraw } from "@/provider";
import { enqueueQuidaxReplay } from "@/queue";

export const cryptoWithdraw = catchAsync(async (req, res) => {
  const { currency, address, network, amount, pin } =
    await validateRequestPayload(req.body, cryptoWithdrawSchema);

  const user = req.user;
  if (!user) throw new AppError("User not found");

  bvnCheck(user);

  const withdrawAmount = Math.abs(Number(amount));

  const service = await cryptoServiceCheck(currency, "withdraw");
  if (!service) throw new AppError("Service not available for this currency");

  const providerId = user.identifier?.quidax;

  if (!providerId) {
    throw new AppError(
      "Crypto account not set up. Please set up your crypto wallet first.",
    );
  }

  let feeResponse = null;
  if (service.name === VendorEnum.QUIDAX) {
    feeResponse = await quidaxGetWithdrawalFee(currency.toLowerCase(), network);
  }

  if (!feeResponse || feeResponse.error || !feeResponse.data) {
    throw new AppError("Unable to fetch withdrawal fee at this time");
  }

  // The user pays the network fee plus axle's markup; `commission` is the
  // markup, kept as settlement once the withdrawal completes.
  const markedFee = markedUpGasFees(
    feeResponse.data,
    service.withdrawalFee,
    true,
  );
  const { fee, commission } = resolveWithdrawalFee(markedFee, withdrawAmount);

  const withdrawalFee = currencyPrecision(currency, fee);
  const totalWithdrawAmount = withdrawAmount + withdrawalFee;

  await pinCheck(pin, user.pin, String(user._id));
  cryptoWalletCheck(user, currency, totalWithdrawAmount);
  delete req.body.pin;

  // Debit amount + fee. Conditional on balance, so it can't overdraw.
  const debitedUser = await debitWallet({
    userId: user._id,
    currency,
    amount: totalWithdrawAmount,
  });

  const finalBalance = walletBalance(debitedUser, currency);
  const initialBalance = finalBalance + totalWithdrawAmount;
  const reference = generateRequestID();

  const txnView = {
    reference,
    currency,
    amount: withdrawAmount,
    withdrawalFee,
    address,
    network,
  };

  const refund = () =>
    creditWallet({
      userId: user._id,
      currency,
      amount: totalWithdrawAmount,
    });

  // Paper trail before touching the provider. The webhook marks it SUCCESS when
  // Quidax confirms settlement.
  const txnPayload: ITransactionPayload = {
    user: user._id as unknown as string,
    reference,
    amount: withdrawAmount,
    activity: ActivityEnum.DEBIT,
    sourceCurrency: currency,
    destinationCurrency: currency,
    exchangeRate: 1,
    description: TxnDesc.cryptoWithdrawal,
    provider: VendorEnum.QUIDAX,
    purpose: PurposeEnum.CRYPTO,
    status: StatusEnum.PROCESSING,
    settlement: 0,
    requestPayload: req.body,
    responsePayload: {},
    initialBalance,
    finalBalance,
    view: txnView,
    meta: {
      ...req.meta,
      commission,
      withdrawalFee,
      // Exactly what was taken from the wallet; a rejection refunds this
      totalDebited: totalWithdrawAmount,
    },
  };

  let txnId: unknown;

  try {
    const txn = await Transaction.create(txnPayload);
    txnId = txn._id;
  } catch (error) {
    await refund();
    throw error;
  }

  let withdrawResponse = null;
  if (service.name === VendorEnum.QUIDAX) {
    withdrawResponse = await quidaxWithdraw(QUIDAX_MAIN_ACCOUNT, {
      currency: currency.toLowerCase(),
      amount: String(currencyPrecision(currency, withdrawAmount)),
      fund_uid: address,
      network,
      reference,
      transaction_note: TxnDesc.cryptoWithdrawal,
      narration: TxnDesc.cryptoWithdrawal,
    });
  }

  await Transaction.updateOne(
    { _id: txnId },
    { $set: { responsePayload: withdrawResponse ?? {} } },
  );

  if (withdrawResponse?.data) {
    return sendResponse(res, 200, "Crypto withdrawal submitted", txnView);
  }

  // Quidax refused the request outright (invalid address, insufficient float...):
  // nothing was sent, so the user gets everything back right now. The claim
  // keeps a racing `withdraw.rejected` webhook from refunding a second time.
  const rejection = quidaxRejection(withdrawResponse?.error);

  if (rejection) {
    const claimed = await Transaction.findOneAndUpdate(
      { _id: txnId, status: StatusEnum.PROCESSING },
      { $set: { status: StatusEnum.FAILED } },
    );

    if (claimed) {
      const refunded = await refund();
      await Transaction.updateOne(
        { _id: txnId },
        { $set: { finalBalance: refunded ? walletBalance(refunded, currency) : initialBalance } },
      );
    }

    throw new AppError(
      rejection.toLowerCase().includes("invalid wallet address")
        ? "Invalid wallet address"
        : "We couldn't process your withdrawal. Please try again.",
    );
  }

  // Outcome unknown (timeout, dropped connection): the withdrawal may or may not
  // exist at Quidax, so don't refund. Chase it by reference until it settles —
  // the webhook handlers do the rest.
  await enqueueQuidaxReplay(
    {
      type: "POLL_WITHDRAW",
      reference,
      quidaxUserId: providerId,
      attempt: 1,
    },
    { delaySeconds: 60 },
  );

  return sendResponse(res, 200, "Crypto withdrawal submitted", {
    ...txnView,
    processed: true,
  });
});
