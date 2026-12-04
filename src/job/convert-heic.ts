import { ENVIRONMENT, s3Client, type IBaseJobType } from "@/common";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  waitUntilObjectExists,
} from "@aws-sdk/client-s3";
import convert from "heic-convert";
import sharp from "sharp";

export interface IConvertHeicJob extends IBaseJobType {
  sourceKey: string;
  targetKey: string;
}

// sharp's prebuilt libvips reads the HEIF container but can't decode HEVC.
const toJpeg = async (buffer: Buffer): Promise<Uint8Array> => {
  const { compression } = await sharp(buffer).metadata();

  if (compression === "hevc") {
    return new Uint8Array(
      await convert({ buffer, format: "JPEG", quality: 0.85 }),
    );
  }

  return sharp(buffer)
    .rotate()
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
};

export const convertHeic = async ({ sourceKey, targetKey }: IConvertHeicJob) => {
  const Bucket = ENVIRONMENT.DIGITAL_OCEAN.BUCKET_NAME;

  // The client PUTs to the presigned URL after this job is queued; a slow
  // upload outlasts the wait and is picked up by the job's retries.
  await waitUntilObjectExists(
    { client: s3Client, maxWaitTime: 20, minDelay: 1, maxDelay: 3 },
    { Bucket, Key: sourceKey },
  );

  const source = await s3Client.send(
    new GetObjectCommand({ Bucket, Key: sourceKey }),
  );
  const heic = Buffer.from(await source.Body!.transformToByteArray());

  await s3Client.send(
    new PutObjectCommand({
      Bucket,
      Key: targetKey,
      Body: await toJpeg(heic),
      ContentType: "image/jpeg",
      ACL: "public-read",
    }),
  );

  await s3Client.send(new DeleteObjectCommand({ Bucket, Key: sourceKey }));
};
