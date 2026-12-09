import { ENVIRONMENT } from "../config";
import { AccessTypeEnum, type IOnboardUser } from "../interface";
import AppError from "./app-error";
import { getCache } from "./cache";

// Admins must use a company address: the support email's domain or truparse.com
export const isTeamEmail = (email: string) => {
  const appDomain = ENVIRONMENT.APP.EMAIL?.split("@")[1]?.toLowerCase();
  const domains = ["truparse.com", ...(appDomain ? [appDomain] : [])];
  const normalized = email.toLowerCase().trim();
  return domains.some((domain) => normalized.endsWith(`@${domain}`));
};

// Resolves an invite token (cached as `ONBOARDING:<token>` when the invite is
// sent) to the invited account's details.
export const onboardingChecker = async (token: string) => {
  const getOnboardingData = await getCache<IOnboardUser>(`ONBOARDING:${token}`);

  if (!getOnboardingData) {
    throw new AppError(
      "Oops! Your onboarding link has expired. Request a new one to continue.",
      400,
    );
  }

  if (getOnboardingData.accessType !== AccessTypeEnum.ADMIN) {
    throw new AppError("Invalid onboarding link", 400);
  }

  return getOnboardingData;
};
