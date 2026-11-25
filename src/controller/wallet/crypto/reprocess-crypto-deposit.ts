import {
  AppError,
  ENVIRONMENT,
  ErrorLevelEnum,
  logger,
  lockSession,
  reportAppError,
  sendResponse,
  StatusEnum,
  TxnDesc,
} from "@/common";
import { completeCryptoDeposit, notifyDepositCredited } from "@/controller/hook";
import { catchAsync } from "@/middleware";
import { Transaction, User } from "@/model";
import {
  quidaxFetchDeposit,
  quidaxGetWithdrawByReference,
  quidaxWithdraw,
} from "@/provider";

/**
 * Admin escape hatch — resume a `cryptoDeposit` transaction left PROCESSING
 * because the sweep-to-main or credit step failed in the webhook.
 *
 * The deposit webhook is not self-resuming: once its transaction exists a
 * replayed webhook is a no-op. This re-runs sweep -> credit for that same
 * transaction. Both steps are idempotent (the sweep is keyed on the txn
 * reference, the credit on the txn still being PROCESSING), so re-running after
 * a partial success is safe.
 *
 * NOT mounted on any router yet: axle has no admin router/guard. Mount it
 * behind an admin guard — never on the user router.
 */
export const reprocessCryptoDeposit = catchAsync(async (req, res) => {
  const { transactionId } = req.params;

  const txn = await Transaction.findById(transactionId)
    .select("+meta view reference status description user")
    .lean();

  if (!txn) throw new AppError("Transaction not found", 404);
  if (txn.description !== TxnDesc.cryptoDeposit) {
    throw new AppError("Not a crypto deposit transaction", 400);
  }
  if (txn.status === StatusEnum.SUCCESS) {
    return sendResponse(res, 200, "Deposit already processed", txn.view);
  }

  const depositId = txn.meta?.depositId as string | undefined;
  const currency = (txn.meta?.currency as string | undefined)?.toLowerCase();
  if (!depositId || !currency) {
    throw new AppError(
      "Transaction is missing depositId/currency in meta — cannot reprocess",
      400,
    );
  }

  const user = await User.findById(txn.user);
  if (!user) throw new AppError("User not found for deposit", 404);

  const quidaxUserId = user.identifier?.quidax;
  if (!quidaxUserId) {
    throw new AppError("User has no Quidax sub-account id", 400);
  }

  // Re-verify the deposit is real and settled before touching balances
  const verification = await quidaxFetchDeposit(quidaxUserId, depositId);
  if (verification.error || !verification.data) {
    throw new AppError("Quidax deposit verification failed", 502);
  }

  const deposit = verification.data.data;
  if (deposit.status !== "accepted") {
    throw new AppError(
      `Quidax deposit is not accepted (status: ${deposit.status}) — cannot reprocess`,
      400,
    );
  }

  // Single-flight, on the same key as the live webhook, so a webhook and a
  // manual reprocess can't race on one deposit
  const lockCount = await lockSession(`DEPOSIT_SUCCESS:${depositId}`);
  if (lockCount > 1) {
    throw new AppError(
      "Another process is handling this deposit — try again shortly",
      409,
    );
  }

  const reference = txn.reference;
  const cryptoAmount = Number(deposit.amount);

  // Sweep: skip if already recorded, otherwise look for an existing Quidax
  // withdraw under this reference before sweeping again
  let sweepResult = txn.meta?.sweepResult;
  if (txn.meta?.sweptToMain !== true) {
    const existingSweep = await quidaxGetWithdrawByReference(
      quidaxUserId,
      reference,
    );

    if (existingSweep.data) {
      sweepResult = existingSweep.data;
    } else {
      const sweep = await quidaxWithdraw(quidaxUserId, {
        currency,
        amount: String(cryptoAmount),
        fund_uid: ENVIRONMENT.QUIDAX.MAIN_ACCOUNT_ID!,
        reference,
        transaction_note: TxnDesc.cryptoWithdrawal,
        narration: TxnDesc.cryptoWithdrawal,
      });

      if (sweep?.error || !sweep?.data) {
        throw new AppError(
          "Main-account sweep failed — transaction left PROCESSING for retry",
          502,
        );
      }
      sweepResult = sweep.data;
    }
  }

  let credited = false;

  try {
    credited = await completeCryptoDeposit({
      transactionId: txn._id,
      userId: user._id,
      currency,
      cryptoAmount,
      sweepResult,
      extraMeta: { reprocessedAt: new Date() },
    });
  } catch (err) {
    reportAppError(
      err instanceof Error ? err : new Error(String(err)),
      `Quidax: manual deposit reprocess credit step failed for deposit ${depositId} — txn left PROCESSING`,
      ErrorLevelEnum.SYSTEM,
      { transactionId, depositId },
    );
    throw new AppError(
      "Credit step failed — transaction left PROCESSING for retry",
      500,
    );
  }

  if (credited) notifyDepositCredited(user, cryptoAmount, currency, reference);

  const refreshed = await Transaction.findById(transactionId)
    .select("+meta status view")
    .lean();

  logger.info(
    `Admin reprocessed crypto deposit ${transactionId} (ref ${reference}) — status now ${refreshed?.status ?? "unknown"}`,
  );

  return sendResponse(
    res,
    200,
    credited ? "Deposit reprocessed and credited" : "Deposit already processed",
    refreshed,
  );
});
