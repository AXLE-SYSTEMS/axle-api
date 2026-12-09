// Bootstraps the first admin: nobody can call the invite route until an admin
// exists. Creates a SUPER_ADMIN invite and prints the onboarding link (no email).
//   bun run src/scripts/invite-super-admin.ts <email> <firstName> <lastName> <phone>
import { AdminRoleEnum, connectDb, ENVIRONMENT, logger } from "@/common";
import { adminInviteLink, createAdminInvite } from "@/controller";
import mongoose from "mongoose";

const run = async () => {
  const [email, firstName, lastName, phone] = process.argv.slice(2);

  if (!email || !firstName || !lastName || !phone) {
    throw new Error(
      "Usage: bun run src/scripts/invite-super-admin.ts <email> <firstName> <lastName> <phone>",
    );
  }

  await connectDb();

  const { token, reinvited } = await createAdminInvite({
    email: email.toLowerCase().trim(),
    firstName,
    lastName,
    phone,
    role: AdminRoleEnum.SUPER_ADMIN,
    permission: [],
  });

  logger.info(`${reinvited ? "Re-invited" : "Invited"} ${email} as SUPER_ADMIN (link valid for 1 hour)`);

  if (ENVIRONMENT.APP.ADMIN_URL) {
    logger.info(`Onboarding link: ${adminInviteLink(token)}`);
  } else {
    logger.info(
      `ADMIN_URL is not set. POST this token with a password to /api/v1/admin/auth/onboarding/complete: ${token}`,
    );
  }
};

run()
  .catch((error) => {
    logger.error("Super admin invite failed: " + (error as Error).message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
    process.exit();
  });
