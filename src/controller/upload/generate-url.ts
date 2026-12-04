import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { AppError, ENVIRONMENT, generateRandomCode, s3Client, sendResponse } from "@/common";
import { catchAsync } from "@/middleware";
import { createJob } from "@/queue";

const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/heif": "heic",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "text/csv": "csv",
};

export const generateUploadUrl = catchAsync(async (req, res) => {
  const fileType = req.query.fileType as string | undefined;
  if (!fileType) throw new AppError("fileType is required", 400);
  const extension = ALLOWED_UPLOAD_TYPES[fileType];
  if (!extension) throw new AppError("Unsupported file type", 400);

  const key = generateRandomCode(10);
  const uploadKey = `${key}.${extension}`;
  // Most browsers and Android can't render HEIC: it lands as-is and a job
  // writes the JPEG that fileUrl points at.
  const fileName = extension === "heic" ? `${key}.jpg` : uploadKey;

  const command = new PutObjectCommand({
    Bucket: ENVIRONMENT.DIGITAL_OCEAN.BUCKET_NAME,
    Key: uploadKey,
    ContentType: fileType,
    ACL: "public-read",
  });
  const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 60 });

  if (uploadKey !== fileName) {
    const job = await createJob({
      type: "CONVERT_HEIC",
      sourceKey: uploadKey,
      targetKey: fileName,
      attempts: 4,
    });
    if (!job) throw new AppError("Unable to process this image. Please try again.", 500);
  }

  return sendResponse(res, 200, "Upload URL generated successfully", {
    uploadUrl,
    fileUrl: `https://${ENVIRONMENT.DIGITAL_OCEAN.BUCKET_NAME}.${ENVIRONMENT.DIGITAL_OCEAN.SPACE_LINK}/${fileName}`,
  });
});
