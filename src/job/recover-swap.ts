import { SwapStage, TxnDesc, type IBaseJobType } from "@/common";
import { Transaction } from "@/model";
import { enqueueQuidaxReplay } from "@/queue";

export interface IRecoverSwap extends IBaseJobType {
  type: "RECOVER_SWAP";
}

// Younger than this is "in flight": the live webhook is still expected
const GRACE_MS = 2 * 60 * 1000;

/**
 * Resumes any crypto swap that started but never reached NOTIFIED (webhook lost,
 * server restarted mid-flow, a step threw).
 *
 * Finds the stuck debit transactions and enqueues one REPLAY_SWAP job each into
 * the rate-limited quidaxReplayQueue. The replay worker drains those at a fixed
 * rate so background retries never crowd out live traffic against Quidax's
 * 20 req/s ceiling.
 *
 * `swapTransactionCompleted` is idempotent (lockSession + per-stage checks) and
 * the replay job id is the transaction id, so re-enqueueing on every tick is safe.
 */
export const recoverSwaps = async () => {
  const cutoff = new Date(Date.now() - GRACE_MS);

  const stuck = await Transaction.find({
    description: TxnDesc.cryptoSwapDebit,
    // Only swaps that are still mid-flow. FAILED swaps (refunded) and
    // NOTIFIED ones are finished.
    "meta.swapStage": { $in: [SwapStage.DEBITED, SwapStage.CREDIT_CREATED] },
    "responsePayload.data.id": { $exists: true },
    updatedAt: { $lt: cutoff },
  })
    .select("_id")
    .lean();

  for (const txn of stuck) {
    await enqueueQuidaxReplay({
      type: "REPLAY_SWAP",
      transactionId: String(txn._id),
    });
  }
};
