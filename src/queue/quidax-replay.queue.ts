import {
  ErrorLevelEnum,
  logger,
  QUIDAX_MAIN_ACCOUNT,
  redis,
  reportAppError,
  StatusEnum,
  type IQuidaxConfirmSwapData,
  type IQuidaxSwapTransactionWebhook,
  type IQuidaxWithdrawSuccessfulWebhook,
} from "@/common";
import {
  swapTransactionCompleted,
  withdrawRejected,
  withdrawSuccessful,
} from "@/controller/hook";
import { Transaction } from "@/model";
import { quidaxGetWithdrawByReference } from "@/provider";
import { Queue, Worker, type ConnectionOptions, type Job } from "bullmq";

export type TQuidaxReplayJob =
  | { type: "REPLAY_SWAP"; transactionId: string }
  | {
      type: "POLL_WITHDRAW";
      reference: string;
      quidaxUserId: string;
      attempt: number;
    };

/**
 * Dedicated queue for replay work that hits Quidax.
 *
 * The worker is rate-limited so these background retries stay well under
 * Quidax's 20 req/s ceiling. Live user-initiated calls (swaps, withdrawals,
 * webhooks) bypass this queue and aren't throttled here.
 *
 * `swapTransactionCompleted` is gated by lockSession + per-stage checks, and
 * `withdrawSuccessful` / `withdrawRejected` by lockSession + a status check on
 * the Transaction, so replays are idempotent.
 */
export const quidaxReplayQueue = new Queue<TQuidaxReplayJob>(
  "quidaxReplayQueue",
  { connection: redis.queue as ConnectionOptions },
);

const QUIDAX_REPLAY_RPS = 5; // leaves ~15 req/s of headroom for live traffic

// POLL_WITHDRAW cap: every 3 minutes for 20 attempts covers a 1-hour window.
// Beyond that we stop and surface an error so a human can investigate.
const MAX_POLL_WITHDRAW_ATTEMPTS = 20;
const POLL_WITHDRAW_INTERVAL_SEC = 180;

const TERMINAL_STATUSES = [
  StatusEnum.SUCCESS,
  StatusEnum.REVERSAL,
  StatusEnum.FAILED,
];

export const quidaxReplayWorker = new Worker<TQuidaxReplayJob>(
  "quidaxReplayQueue",
  async (job: Job<TQuidaxReplayJob>) => {
    if (job.data.type === "REPLAY_SWAP") {
      const { transactionId } = job.data;

      const txn = await Transaction.findById(transactionId)
        .select("+meta +responsePayload reference")
        .lean();
      if (!txn) return;

      const swapData = txn.responsePayload?.data as
        | IQuidaxConfirmSwapData
        | undefined;
      if (!swapData?.id) return;

      const payload: IQuidaxSwapTransactionWebhook = {
        event: "swap_transaction.completed",
        data: swapData,
      };

      try {
        await swapTransactionCompleted(payload);
      } catch (err) {
        reportAppError(
          err instanceof Error ? err : new Error(String(err)),
          `quidaxReplayWorker: REPLAY_SWAP failed for swap ${swapData.id} (ref ${txn.reference})`,
          ErrorLevelEnum.SYSTEM,
          { swapId: swapData.id, reference: txn.reference },
        );
      }
      return;
    }

    if (job.data.type === "POLL_WITHDRAW") {
      const { reference, quidaxUserId, attempt } = job.data;

      const txn = await Transaction.findOne({ reference })
        .select("status reference")
        .lean();
      if (!txn) return;
      if (TERMINAL_STATUSES.includes(txn.status)) return;

      const retry = (reason: string) => {
        if (attempt < MAX_POLL_WITHDRAW_ATTEMPTS) {
          return enqueueQuidaxReplay(
            {
              type: "POLL_WITHDRAW",
              reference,
              quidaxUserId,
              attempt: attempt + 1,
            },
            { delaySeconds: POLL_WITHDRAW_INTERVAL_SEC },
          );
        }

        reportAppError(
          null,
          `quidaxReplayWorker: POLL_WITHDRAW gave up after ${MAX_POLL_WITHDRAW_ATTEMPTS} attempts (${reason}) for ${reference}`,
          ErrorLevelEnum.SYSTEM,
          { reference, quidaxUserId },
        );
      };

      const verification = await quidaxGetWithdrawByReference(
        QUIDAX_MAIN_ACCOUNT,
        reference,
      );

      // Transient (or not created at Quidax yet) — try again while we can
      if (verification.error || !verification.data) {
        await retry("verify failure");
        return;
      }

      const remoteStatus = verification.data.status.toLowerCase();
      const synthesized: IQuidaxWithdrawSuccessfulWebhook = {
        event:
          remoteStatus === "done"
            ? "withdraw.successful"
            : remoteStatus === "rejected" || remoteStatus === "failed"
              ? "withdraw.rejected"
              : "withdraw.processing",
        data: verification.data,
      };

      try {
        if (remoteStatus === "done") {
          await withdrawSuccessful(synthesized);
          return;
        }
        if (remoteStatus === "rejected" || remoteStatus === "failed") {
          await withdrawRejected(synthesized);
          return;
        }
      } catch (err) {
        reportAppError(
          err instanceof Error ? err : new Error(String(err)),
          `quidaxReplayWorker: POLL_WITHDRAW handler threw for ${reference}`,
          ErrorLevelEnum.SYSTEM,
          { reference, quidaxUserId, remoteStatus },
        );
        return;
      }

      // Still processing at Quidax
      await retry(`still ${remoteStatus}`);
    }
  },
  {
    connection: redis.queue as ConnectionOptions,
    concurrency: QUIDAX_REPLAY_RPS,
    limiter: { max: QUIDAX_REPLAY_RPS, duration: 1000 },
  },
);

quidaxReplayWorker.on("error", (err) => {
  logger.error(`quidaxReplayWorker error: ${err}`);
});

const buildJobId = (job: TQuidaxReplayJob): string => {
  if (job.type === "REPLAY_SWAP") return `REPLAY_SWAP:${job.transactionId}`;
  return `POLL_WITHDRAW:${job.reference}:${job.attempt}`;
};

export const enqueueQuidaxReplay = async (
  job: TQuidaxReplayJob,
  opts: { delaySeconds?: number } = {},
) => {
  await quidaxReplayQueue
    .add(job.type, job, {
      jobId: buildJobId(job),
      delay: opts.delaySeconds ? opts.delaySeconds * 1000 : undefined,
      removeOnComplete: true,
      removeOnFail: { age: 60 * 60 * 24 },
    })
    .catch((err) => {
      logger.error(`enqueueQuidaxReplay error: ${err}`);
    });
};
