import {
  ActivityEnum,
  AppError,
  creditWallet,
  CryptoCurrencyEnum,
  decryptQuidaxEmail,
  ENVIRONMENT,
  ErrorLevelEnum,
  FiatCurrencyEnum,
  generateRequestID,
  lockSession,
  logger,
  PurposeEnum,
  QUIDAX_MAIN_ACCOUNT,
  reportAppError,
  sendResponse,
  StatusEnum,
  SwapStage,
  TxnDesc,
  VendorEnum,
  type IQuidaxCryptoDepositData,
  type IQuidaxDepositSuccessfulWebhook,
  type IQuidaxSwapTransactionWebhook,
  type IQuidaxWithdrawSuccessfulWebhook,
  type ITransactionPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { Transaction, User, type IUserDocument } from "@/model";
import {
  quidaxFetchDeposit,
  quidaxGetWithdrawByReference,
  quidaxWithdraw,
} from "@/provider";
import { createJob, enqueueQuidaxReplay } from "@/queue";
import type { Response } from "express";
import mongoose from "mongoose";

const asContext = (payload: unknown) => payload as Record<string, unknown>;

const isCryptoCurrency = (currency: string): currency is Lowercase<CryptoCurrencyEnum> =>
  Object.values(CryptoCurrencyEnum).includes(
    currency.toUpperCase() as CryptoCurrencyEnum,
  );

// Only DuplicateKey (E11000) means "this record already exists"
const isDuplicateKeyError = (error: unknown) =>
  (error as { code?: number } | null)?.code === 11000;

const sendNotificationEmail = (
  user: Pick<IUserDocument, "email">,
  subject: string,
  template: string,
) => {
  createJob({
    type: "SEND_EMAIL",
    priority: 1,
    to: user.email,
    subject: `${ENVIRONMENT.APP.NAME} - ${subject}`,
    template,
  });
};

export const quidaxHook = catchAsync(async (req, res: Response) => {
  const payload = req.body;

  switch (payload?.event) {
    case "deposit.successful":
      await depositSuccessful(payload as IQuidaxDepositSuccessfulWebhook);
      break;

    case "withdraw.created":
      await withdrawCreated(payload as IQuidaxWithdrawSuccessfulWebhook);
      break;

    case "withdraw.successful":
      await withdrawSuccessful(payload as IQuidaxWithdrawSuccessfulWebhook);
      break;

    case "withdraw.rejected":
      await withdrawRejected(payload as IQuidaxWithdrawSuccessfulWebhook);
      break;

    case "swap_transaction.completed":
      await swapTransactionCompleted(payload as IQuidaxSwapTransactionWebhook);
      break;

    case "swap_transaction.reversed":
      await swapTransactionReversed(payload as IQuidaxSwapTransactionWebhook);
      break;

    case "swap_transaction.failed":
      await swapTransactionFailed(payload as IQuidaxSwapTransactionWebhook);
      break;

    default:
      break;
  }

  // Always acknowledge: Quidax retries on non-2xx, and every handler above is
  // idempotent and self-reporting.
  return sendResponse(res, 200, "ok");
});

// ---------------------------------------------------------------------------
// Deposits
// ---------------------------------------------------------------------------

/**
 * The second half of a deposit: atomically claim the PROCESSING transaction
 * (PROCESSING -> SUCCESS) and credit the wallet in the same session, so the
 * wallet is credited exactly once however many times this runs. Shared by the
 * live webhook and the admin reprocess.
 *
 * Returns true when this call did the credit.
 */
export const completeCryptoDeposit = async (option: {
  transactionId: unknown;
  userId: unknown;
  currency: string;
  cryptoAmount: number;
  sweepResult: unknown;
  extraMeta?: Record<string, unknown>;
}) => {
  const { transactionId, userId, currency, cryptoAmount, sweepResult } = option;

  let credited = false;
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      credited = false;

      const claimed = await Transaction.findOneAndUpdate(
        { _id: transactionId, status: StatusEnum.PROCESSING },
        { $set: { status: StatusEnum.SUCCESS } },
        { session, new: true },
      );

      // Already credited by a concurrent or earlier run
      if (!claimed) return;

      const updatedUser = await creditWallet({
        userId,
        currency,
        amount: cryptoAmount,
        session,
      });

      if (!updatedUser) {
        throw new AppError("User not found during wallet credit");
      }

      const finalBalance =
        updatedUser.wallet?.crypto?.[
          currency.toUpperCase() as CryptoCurrencyEnum
        ]?.balance ?? 0;

      await Transaction.updateOne(
        { _id: transactionId },
        {
          $set: {
            initialBalance: finalBalance - Math.abs(cryptoAmount),
            finalBalance,
            "meta.sweptToMain": true,
            "meta.sweepResult": sweepResult,
            ...(option.extraMeta &&
              Object.fromEntries(
                Object.entries(option.extraMeta).map(([k, v]) => [`meta.${k}`, v]),
              )),
          },
        },
        { session },
      );

      credited = true;
    });
  } finally {
    await session.endSession();
  }

  return credited;
};

export const notifyDepositCredited = (
  user: Pick<IUserDocument, "email">,
  amount: number,
  currency: string,
  reference: string,
) => {
  sendNotificationEmail(
    user,
    `${amount} ${currency.toUpperCase()} deposit received`,
    `Your deposit of ${amount} ${currency.toUpperCase()} has been confirmed and credited to your ${ENVIRONMENT.APP.NAME} wallet. Reference: ${reference}.`,
  );
};

export const depositSuccessful = async (
  payload: IQuidaxDepositSuccessfulWebhook,
) => {
  const { data } = payload;
  const quidaxUserId = data.user.id;
  const depositId = data.id;
  const currency = data.currency.toLowerCase();

  // Only the crypto wallets axle supports can be credited
  if (!isCryptoCurrency(currency)) {
    reportAppError(
      null,
      `Quidax: deposit ${depositId} in unsupported currency ${currency} — ignored`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  // Match on both the sub-account id and the (decrypted) email so a payload
  // can't be pointed at an arbitrary user.
  const user = await User.findOne({
    "identifier.quidax": quidaxUserId,
    email: decryptQuidaxEmail(data.user.email),
  });

  if (!user) {
    reportAppError(
      new Error("User not found for Quidax deposit"),
      `Quidax: no user with identifier.quidax = ${quidaxUserId}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  // Re-fetch the deposit from Quidax to confirm it is real and fully settled
  // before crediting anyone.
  const verification = await quidaxFetchDeposit(quidaxUserId, depositId);

  if (verification.error || !verification.data) {
    reportAppError(
      null,
      `Quidax: deposit verification failed for deposit ${depositId}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const deposit: IQuidaxCryptoDepositData = verification.data.data;

  if (deposit.status !== "accepted") return;

  // Single-flight: duplicate deliveries must not race on the same deposit
  const lockCount = await lockSession(`DEPOSIT_SUCCESS:${depositId}`);
  if (lockCount > 1) {
    logger.info(`Quidax: duplicate deposit.successful in flight for ${depositId}`);
    return;
  }

  // NGN rate derived from Quidax's own converted_balance figure:
  // rate = wallet total in NGN / wallet total in crypto
  const cryptoAmount = Number(deposit.amount);
  const cryptoBalance = Number(deposit.wallet.balance);
  const convertedBalance = Number(deposit.wallet.converted_balance);
  const rate = cryptoBalance > 0 ? convertedBalance / cryptoBalance : 0;

  const wallet = user.wallet?.crypto?.[currency.toUpperCase() as CryptoCurrencyEnum];
  const reference = generateRequestID();
  const upper = currency.toUpperCase();

  const txnPayload: ITransactionPayload = {
    user: user._id as unknown as string,
    // A deposit is credited once: the unique sessionId makes the database
    // itself reject a second transaction for the same Quidax deposit.
    sessionId: `QUIDAX_DEPOSIT:${depositId}`,
    reference,
    amount: cryptoAmount,
    activity: ActivityEnum.CREDIT,
    sourceCurrency: upper,
    destinationCurrency: upper,
    exchangeRate: 1,
    description: TxnDesc.cryptoDeposit,
    provider: VendorEnum.QUIDAX,
    purpose: PurposeEnum.CRYPTO,
    status: StatusEnum.PROCESSING,
    settlement: 0,
    requestPayload: asContext(payload),
    initialBalance: wallet?.balance ?? 0,
    finalBalance: wallet?.balance ?? 0,
    view: {
      reference,
      currency: upper,
      amount: cryptoAmount,
      rate,
      network: deposit.payment_address.network || deposit.wallet.default_network,
      txid: deposit.txid,
      date: new Date(),
    },
    meta: {
      cryptoAmount,
      cryptoBalance,
      currency: upper,
      rate,
      referenceAmount: convertedBalance,
      referenceCurrency: deposit.wallet.reference_currency,
      txid: deposit.txid,
      depositId,
      sweptToMain: false,
    },
  };

  let txnId: unknown;

  try {
    const txn = await Transaction.create(txnPayload);
    txnId = txn._id;
  } catch (error) {
    // Already recorded — this webhook is a replay
    if (isDuplicateKeyError(error)) return;
    throw error;
  }

  // Sweep the deposit from the user's sub-account into axle's main account
  // BEFORE crediting: axle only credits funds it controls. On failure the txn
  // stays PROCESSING and the admin reprocess retries it without double-crediting.
  const sweep = await quidaxWithdraw(quidaxUserId, {
    currency,
    amount: String(cryptoAmount),
    fund_uid: ENVIRONMENT.QUIDAX.MAIN_ACCOUNT_ID!,
    reference,
    transaction_note: TxnDesc.cryptoWithdrawal,
    narration: TxnDesc.cryptoWithdrawal,
  });

  if (sweep?.error || !sweep?.data) {
    reportAppError(
      null,
      `Quidax: main-account sweep failed for deposit ${depositId} — txn left PROCESSING for retry`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  try {
    const credited = await completeCryptoDeposit({
      transactionId: txnId,
      userId: user._id,
      currency,
      cryptoAmount,
      sweepResult: sweep.data,
    });

    if (credited) notifyDepositCredited(user, cryptoAmount, currency, reference);
  } catch (err) {
    reportAppError(
      err instanceof Error ? err : new Error(String(err)),
      `Quidax: credit step failed for deposit ${depositId} after sweep — txn left PROCESSING`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
  }
};

// ---------------------------------------------------------------------------
// Withdrawals
// ---------------------------------------------------------------------------

/**
 * `withdraw.created`: schedule a delayed poll against Quidax to chase the
 * final status in case `withdraw.successful` / `withdraw.rejected` never
 * arrives. The poll re-enqueues itself every 3 minutes (up to ~1 hour) and
 * stops the moment the transaction reaches a terminal state.
 *
 * Duplicate deliveries don't pile up polls: the job id is
 * `POLL_WITHDRAW:{reference}:{attempt}`.
 */
export const withdrawCreated = async (
  payload: IQuidaxWithdrawSuccessfulWebhook,
) => {
  const { data } = payload;
  const reference = data.reference;

  if (!reference) {
    reportAppError(
      null,
      `Quidax: withdraw.created received with no reference — id: ${data.id}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const withdrawTxn = await Transaction.findOne({ reference }, { status: 1 }).lean();

  if (!withdrawTxn) {
    // Likely a race with the request-side persist; poll anyway, the worker
    // re-checks the lookup before doing any work.
    logger.info(
      `Quidax: withdraw.created arrived before local txn for ref ${reference}; scheduling poll anyway`,
    );
  } else if (withdrawTxn.status !== StatusEnum.PROCESSING) {
    return;
  }

  await enqueueQuidaxReplay(
    {
      type: "POLL_WITHDRAW",
      reference,
      quidaxUserId: data.user.id,
      attempt: 1,
    },
    { delaySeconds: 3 * 60 },
  );
};

/**
 * `withdraw.successful`: PROCESSING -> SUCCESS and notify. Gated by
 * `lockSession("WITHDRAW_SUCCESS:{reference}")` so duplicate deliveries don't
 * race, and re-verified against Quidax before anything is touched.
 */
export const withdrawSuccessful = async (
  payload: IQuidaxWithdrawSuccessfulWebhook,
) => {
  const { data } = payload;
  const reference = data.reference;

  if (data.status.toLowerCase() !== "done") {
    reportAppError(
      null,
      `Quidax: withdraw.successful received with status ${data.status} — id: ${data.id}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  if (!reference) {
    reportAppError(
      null,
      `Quidax: withdraw.successful received with no reference — id: ${data.id}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const lockCount = await lockSession(`WITHDRAW_SUCCESS:${reference}`);
  if (lockCount > 1) return;

  // Filters out non-user withdrawals (deposit sweeps reuse the deposit
  // reference) and handles idempotency in one lookup.
  const existingTxn = await Transaction.findOne({
    reference,
    description: TxnDesc.cryptoWithdrawal,
  }).schemaLevelProjections(false);

  if (!existingTxn) return;
  if (existingTxn.status !== StatusEnum.PROCESSING) return;

  // Re-verify with Quidax before touching the transaction
  const verification = await quidaxGetWithdrawByReference(
    QUIDAX_MAIN_ACCOUNT,
    reference,
  );

  if (verification.error || !verification.data) {
    reportAppError(
      null,
      `Quidax: withdrawal verification failed for withdraw ${data.id}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  if (verification.data.status.toLowerCase() !== "done") {
    reportAppError(
      null,
      `Quidax: withdrawal re-verification returned status ${verification.data.status} for withdraw ${data.id}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const updated = await Transaction.findOneAndUpdate(
    { reference, status: StatusEnum.PROCESSING },
    {
      $set: {
        status: StatusEnum.SUCCESS,
        settlement: existingTxn.meta?.commission ?? 0,
        "meta.webhook": payload,
        "meta.txid": data.txid,
        "meta.doneAt": data.done_at,
      },
    },
    { new: true },
  ).schemaLevelProjections(false);

  if (!updated) return;

  const user = await User.findById(updated.user);
  if (!user) return;

  const currency = String(updated.view.currency).toUpperCase();
  const amount = Number(data.amount);

  sendNotificationEmail(
    user,
    `${amount} ${currency} withdrawal successful`,
    `Your withdrawal of ${amount} ${currency} has been processed successfully. Reference: ${reference}.`,
  );

  createJob({
    type: "PROCESS_BADGE",
    userId: String(user._id),
    service: PurposeEnum.CRYPTO,
  });
};

/**
 * `withdraw.rejected`: PROCESSING -> REVERSAL and return the funds.
 *
 * The refund is the amount axle actually debited (stored on the transaction),
 * never a figure from the webhook, and the rejection is re-verified against
 * Quidax first — the reference is visible to the user, so an unverified
 * rejection would let anyone refund their own withdrawal.
 */
export const withdrawRejected = async (
  payload: IQuidaxWithdrawSuccessfulWebhook,
) => {
  const { data } = payload;
  const reference = data.reference;

  if (!reference) {
    reportAppError(
      null,
      `Quidax: withdraw.rejected received with no reference — id: ${data.id}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const lockCount = await lockSession(`WITHDRAW_REJECTED:${reference}`);
  if (lockCount > 1) return;

  // Ignore non-user withdrawals (deposit sweeps reuse the deposit reference)
  const withdrawTxn = await Transaction.findOne({
    reference,
    description: TxnDesc.cryptoWithdrawal,
  }).schemaLevelProjections(false);

  if (!withdrawTxn || withdrawTxn.status !== StatusEnum.PROCESSING) return;

  const verification = await quidaxGetWithdrawByReference(
    QUIDAX_MAIN_ACCOUNT,
    reference,
  );

  const remoteStatus = verification.data?.status?.toLowerCase();

  if (remoteStatus !== "rejected" && remoteStatus !== "failed") {
    reportAppError(
      null,
      `Quidax: withdraw.rejected for ${reference} not confirmed by Quidax (status: ${remoteStatus ?? "unknown"}) — no refund`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const transaction = await Transaction.findOneAndUpdate(
    { reference, status: StatusEnum.PROCESSING },
    { $set: { status: StatusEnum.REVERSAL, "meta.webhook": payload } },
    { new: true },
  ).schemaLevelProjections(false);

  if (!transaction) return;

  const currency = String(transaction.view.currency).toUpperCase();
  // amount + network fee: what the withdraw debit actually took
  const refundAmount = Math.abs(
    Number(transaction.meta?.totalDebited ?? transaction.amount),
  );

  const user = await creditWallet({
    userId: transaction.user,
    currency,
    amount: refundAmount,
  });

  if (!user) {
    reportAppError(
      null,
      `Quidax: user not found when reversing withdraw ref ${reference}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  await Transaction.updateOne(
    { _id: transaction._id },
    {
      $set: {
        finalBalance:
          user.wallet?.crypto?.[currency as CryptoCurrencyEnum]?.balance ?? 0,
      },
    },
  );

  sendNotificationEmail(
    user,
    `${refundAmount} ${currency} withdrawal rejected`,
    `Your withdrawal of ${currency} was rejected and ${refundAmount} ${currency} has been returned to your ${ENVIRONMENT.APP.NAME} wallet. Reference: ${reference}.`,
  );
};

// ---------------------------------------------------------------------------
// Swaps
// ---------------------------------------------------------------------------

/**
 * Stage-based, resumable handler for `swap_transaction.completed`.
 *
 * The debit transaction's `meta.swapStage` is the source of truth for where we
 * are. Each step persists its result before the next one runs, so a re-fired
 * webhook (or the recovery sweep) resumes from the last completed stage:
 *
 *   PROCESSING debit
 *     -> SUCCESS            Quidax confirmed the swap
 *     -> CREDIT_CREATED     credit txn created + destination wallet topped up
 *     -> NOTIFIED           email sent
 */
export const swapTransactionCompleted = async (
  payload: IQuidaxSwapTransactionWebhook,
) => {
  const swapId = payload.data.id;

  const lockCount = await lockSession(`SWAP_SUCCESS:${swapId}`);
  if (lockCount > 1) return;

  // Step 1: find the debit txn and flip PROCESSING -> SUCCESS. A txn that
  // already settled some other way (reversed/failed) must never be flipped
  // back by a late or replayed "completed".
  const txn = await Transaction.findOneAndUpdate(
    {
      "responsePayload.data.id": swapId,
      status: { $in: [StatusEnum.PROCESSING, StatusEnum.SUCCESS] },
    },
    { $set: { status: StatusEnum.SUCCESS, "meta.webhook": payload } },
    { new: true },
  ).schemaLevelProjections(false);

  if (!txn) {
    reportAppError(
      null,
      `Quidax: no open transaction found for completed swap ${swapId}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const fromCurrency: string = txn.view.fromCurrency;
  const toCurrency: string = txn.view.toCurrency;
  const creditAmount = txn.meta?.creditAmount;
  const commission = txn.meta?.commission;
  const actualToAmount = Number(payload.data.received_amount);
  const debitRef = txn.reference;

  if (typeof creditAmount !== "number" || typeof commission !== "number") {
    reportAppError(
      null,
      `Quidax: missing creditAmount/commission in meta for swap ${swapId}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  let stage: string | undefined = txn.meta?.swapStage;

  // Step 2: create the credit txn and top up the destination wallet, atomically
  if (stage === SwapStage.DEBITED) {
    const session = await mongoose.startSession();

    try {
      await session.withTransaction(async () => {
        // Idempotency is keyed on the debit ref held in the credit txn's meta,
        // not on the credit ref (which is fresh on every retry).
        const alreadyCredited = await Transaction.exists({
          "meta.debitRef": debitRef,
          description: TxnDesc.cryptoSwapCredit,
        }).session(session);

        const creditRef = generateRequestID();

        if (!alreadyCredited) {
          const creditedUser = await creditWallet({
            userId: txn.user,
            currency: toCurrency,
            amount: creditAmount,
            session,
          });

          if (!creditedUser) {
            throw new AppError(
              `Quidax: user not found when crediting swap ${swapId}`,
            );
          }

          const finalBalance =
            toCurrency.toUpperCase() === FiatCurrencyEnum.NGN
              ? (creditedUser.wallet.fiat[FiatCurrencyEnum.NGN]?.balance ?? 0)
              : (creditedUser.wallet.crypto?.[toCurrency as CryptoCurrencyEnum]
                  ?.balance ?? 0);

          const creditPayload: ITransactionPayload = {
            user: txn.user as unknown as string,
            // DB-level guard: one credit per Quidax swap, ever
            sessionId: `QUIDAX_SWAP_CREDIT:${swapId}`,
            reference: creditRef,
            amount: creditAmount,
            activity: ActivityEnum.CREDIT,
            sourceCurrency: fromCurrency,
            destinationCurrency: toCurrency,
            exchangeRate: txn.exchangeRate,
            description: TxnDesc.cryptoSwapCredit,
            provider: VendorEnum.QUIDAX,
            purpose: PurposeEnum.CRYPTO,
            status: StatusEnum.SUCCESS,
            settlement: commission,
            requestPayload: asContext(payload),
            initialBalance: finalBalance - creditAmount,
            finalBalance,
            view: {
              ...txn.view,
              reference: creditRef,
              amount: creditAmount,
            },
            meta: { swapId, debitRef, commission, actualToAmount },
          };

          await Transaction.create([creditPayload], { session });
        }

        await Transaction.updateOne(
          { _id: txn._id },
          {
            $set: {
              "meta.swapStage": SwapStage.CREDIT_CREATED,
              "meta.creditRef": creditRef,
            },
          },
          { session },
        );
      });

      stage = SwapStage.CREDIT_CREATED;
    } catch (err) {
      reportAppError(
        err instanceof Error ? err : new Error(String(err)),
        `Quidax: credit creation failed for swap ${swapId} — will retry`,
        ErrorLevelEnum.SYSTEM,
        asContext(payload),
      );
      return;
    } finally {
      await session.endSession();
    }
  }

  // Step 3: notify
  if (stage === SwapStage.CREDIT_CREATED) {
    const user = await User.findById(txn.user);

    if (user) {
      sendNotificationEmail(
        user,
        `${fromCurrency} → ${toCurrency} swap successful`,
        `Your swap of ${txn.view.fromAmount} ${fromCurrency} to ${creditAmount} ${toCurrency} has been completed successfully. Reference: ${debitRef}.`,
      );

      createJob({
        type: "PROCESS_BADGE",
        userId: String(user._id),
        service: PurposeEnum.CRYPTO,
      });
    }

    await Transaction.updateOne(
      { _id: txn._id },
      { $set: { "meta.swapStage": SwapStage.NOTIFIED } },
    );
  }
};

/**
 * Shared body of `swap_transaction.reversed` / `.failed`: claim the PROCESSING
 * debit transaction into its closing status, then give the user back what the
 * swap debit took (and the axle coins it earned).
 *
 * Claim-then-refund means the refund happens at most once per swap; a swap that
 * already completed or settled is never touched.
 */
const unwindSwap = async (
  payload: IQuidaxSwapTransactionWebhook,
  closingStatus: StatusEnum.REVERSAL | StatusEnum.FAILED,
  label: string,
) => {
  const swapId = payload.data.id;

  const lockCount = await lockSession(`SWAP_${label}:${swapId}`);
  if (lockCount > 1) return;

  const txn = await Transaction.findOneAndUpdate(
    { "responsePayload.data.id": swapId, status: StatusEnum.PROCESSING },
    {
      $set: {
        status: closingStatus,
        "meta.webhook": payload,
        "meta.swapStage": SwapStage.FAILED,
      },
    },
    { new: true },
  ).schemaLevelProjections(false);

  if (!txn) {
    reportAppError(
      null,
      `Quidax: no PROCESSING transaction found for ${label.toLowerCase()} swap ${swapId}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const fromCurrency: string = txn.view.fromCurrency;

  const user = await creditWallet({
    userId: txn.user,
    currency: fromCurrency,
    amount: Math.abs(txn.amount),
    service: "stablecoinConversion",
  });

  if (!user) {
    reportAppError(
      null,
      `Quidax: user not found when unwinding ${label.toLowerCase()} swap ${swapId}`,
      ErrorLevelEnum.SYSTEM,
      asContext(payload),
    );
    return;
  }

  const refunded =
    fromCurrency.toUpperCase() === FiatCurrencyEnum.NGN
      ? (user.wallet.fiat[FiatCurrencyEnum.NGN]?.balance ?? 0)
      : (user.wallet.crypto?.[fromCurrency as CryptoCurrencyEnum]?.balance ?? 0);

  await Transaction.updateOne(
    { _id: txn._id },
    { $set: { finalBalance: refunded } },
  );

  sendNotificationEmail(
    user,
    `${fromCurrency} swap ${closingStatus === StatusEnum.REVERSAL ? "reversed" : "failed"}`,
    `Your swap of ${Math.abs(txn.amount)} ${fromCurrency} could not be completed. The funds have been returned to your ${ENVIRONMENT.APP.NAME} wallet. Reference: ${txn.reference}.`,
  );
};

export const swapTransactionReversed = async (
  payload: IQuidaxSwapTransactionWebhook,
) => unwindSwap(payload, StatusEnum.REVERSAL, "REVERSAL");

export const swapTransactionFailed = async (
  payload: IQuidaxSwapTransactionWebhook,
) => unwindSwap(payload, StatusEnum.FAILED, "FAILED");
