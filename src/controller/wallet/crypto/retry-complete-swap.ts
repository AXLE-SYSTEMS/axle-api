import {
  AppError,
  logger,
  sendResponse,
  SwapStage,
  TxnDesc,
  type IQuidaxConfirmSwapData,
  type IQuidaxSwapTransactionWebhook,
} from "@/common";
import { swapTransactionCompleted } from "@/controller/hook";
import { catchAsync } from "@/middleware";
import { Transaction } from "@/model";

/**
 * Admin escape hatch — force a stuck `cryptoSwapDebit` transaction through
 * `swapTransactionCompleted`. Builds the same payload the recovery sweep and
 * the replay worker use and runs the handler inline. The handler is idempotent
 * (lockSession + per-stage checks), so a no-op replay is safe.
 *
 * NOT mounted on any router yet: axle has no admin router/guard. Mount it
 * behind an admin guard — never on the user router.
 */
export const retryCompleteSwap = catchAsync(async (req, res) => {
  const { transactionId } = req.params;

  const txn = await Transaction.findById(transactionId)
    .select("+meta +responsePayload description reference")
    .lean();

  if (!txn) throw new AppError("Transaction not found", 404);
  if (txn.description !== TxnDesc.cryptoSwapDebit) {
    throw new AppError("Not a crypto swap debit transaction", 400);
  }
  if (txn.meta?.swapStage === SwapStage.NOTIFIED) {
    return sendResponse(res, 200, "Swap already completed", txn.view);
  }

  const swapData = txn.responsePayload?.data as
    | IQuidaxConfirmSwapData
    | undefined;
  if (!swapData?.id) {
    throw new AppError(
      "Transaction has no Quidax swap id in responsePayload — cannot replay",
      400,
    );
  }

  // The handler only resumes from DEBITED or CREDIT_CREATED — rewind anything
  // else (e.g. a txn marked FAILED) so the replay picks it up
  if (
    txn.meta?.swapStage !== SwapStage.DEBITED &&
    txn.meta?.swapStage !== SwapStage.CREDIT_CREATED
  ) {
    await Transaction.updateOne(
      { _id: txn._id },
      { $set: { "meta.swapStage": SwapStage.DEBITED } },
    );
  }

  const payload: IQuidaxSwapTransactionWebhook = {
    event: "swap_transaction.completed",
    data: swapData,
  };

  await swapTransactionCompleted(payload);

  const refreshed = await Transaction.findById(transactionId)
    .select("+meta status view")
    .lean();

  logger.info(
    `Admin force-completed crypto swap ${transactionId} (ref ${txn.reference}) — stage now ${refreshed?.meta?.swapStage ?? "unknown"}`,
  );

  return sendResponse(
    res,
    200,
    `Swap replay invoked — stage now ${refreshed?.meta?.swapStage ?? "unknown"}`,
    refreshed,
  );
});
