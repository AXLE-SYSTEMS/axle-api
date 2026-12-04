import { logger, redis, type JOB_TYPE, type TJobData } from "@/common";
import {
  autosaveBeneficiary,
  convertHeic,
  generateMultiCurrency,
  processBadge,
  processReferralBonus,
  processReferralJoin,
  processTransactionScore,
  processKycComplete,
  processStaticAccount,
  recoverSwaps,
  uploadImageToDigitalOcean,
} from "@/job";
import { sendEmail } from "@/provider";
import {
  Worker,
  type ConnectionOptions,
  type Job,
  type WorkerOptions,
} from "bullmq";

// define worker options
interface MainWorkerOptions extends WorkerOptions {}

const mainWorkerOptions: MainWorkerOptions = {
  connection: redis.queue as ConnectionOptions,
  concurrency: 5,
  removeOnFail: { count: 0 },
};

// create a worker to process jobs from the job queue
export const mainWorker = new Worker<TJobData>(
  "mainQueue",
  async (job: Job) => {
    const type = job.data.type;

    switch (type as JOB_TYPE) {
      case "SEND_EMAIL":
        return await sendEmail(job.data);
      case "PROCESS_STATIC_ACCOUNT":
        return await processStaticAccount(job.data);
      case "UPLOAD_IMAGE_TO_DIGITAL_OCEAN":
        return await uploadImageToDigitalOcean(job.data);
      case "CONVERT_HEIC":
        return await convertHeic(job.data);
      case "GENERATE_MULTICURRENCY_ACCOUNT":
        return await generateMultiCurrency();
      case "SAVE_BENEFICIARY":
        return await autosaveBeneficiary(job.data);
      case "PROCESS_REFERRAL_BONUS":
        return await processReferralBonus(job.data);
      case "PROCESS_REFERRAL_JOIN":
        return await processReferralJoin(job.data);
      case "PROCESS_TRANSACTION_SCORE":
        return await processTransactionScore(job.data);
      case "PROCESS_BADGE":
        return await processBadge(job.data);
      case "PROCESS_KYC_COMPLETE":
        return await processKycComplete(job.data);
      case "RECOVER_SWAP":
        return await recoverSwaps();
      default:
        //TODO:  Add monitor in the future
        logger.error(`Unknown job type: ${type}`);
    }
  },
  mainWorkerOptions,
);

mainWorker.on("error", (err: any) => {
  logger.error(`Error processing job: ${err}`);
});
