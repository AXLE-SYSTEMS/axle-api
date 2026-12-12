import {
  AppError,
  DEFAULT_CARD_ADDRESS,
  type IEversendCardUserPayload,
} from "@/common";
import { User, type IUserDocument } from "@/model";
import { eversendCardUser } from "@/provider";

/**
 * Eversend cards require the user to first exist as an Eversend "card user".
 * If this user has no `identifier.eversend` yet, provision one now and persist
 * its id to the user before we create the card. Updates `user` in place.
 */
export const ensureEversendCardUser = async (user: IUserDocument) => {
  if (user.identifier?.eversend) return user.identifier.eversend;

  const cardUserPayload: IEversendCardUserPayload = {
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    phone: `${user.dialCode}${user.phone}`,
    //TODO: Users need to use their own address after KYC is implemented. For now, we use a default address for all users.
    country: DEFAULT_CARD_ADDRESS.country,
    state: DEFAULT_CARD_ADDRESS.state,
    city: DEFAULT_CARD_ADDRESS.city,
    address: DEFAULT_CARD_ADDRESS.address,
    zipCode: DEFAULT_CARD_ADDRESS.zipCode,
    //TODO: KYC not yet collected — placeholder identity details for now
    idType: "Passport",
    idNumber: String(user._id),
  };

  const cardUser = await eversendCardUser(cardUserPayload);

  if (cardUser.error || !cardUser.data) {
    throw new AppError("Unable to set up your card profile. Try again");
  }

  const eversendUserId = cardUser.data.data.userId;

  await User.findByIdAndUpdate(user._id, {
    $set: { "identifier.eversend": eversendUserId },
  });

  // Reflect the new identifier on the in-memory user for the rest of the flow
  user.identifier = { ...(user.identifier ?? {}), eversend: eversendUserId };

  return eversendUserId;
};

// Mask sensitive card details before persisting them in the transaction payload.
// Each character of securityCode, expiration and number is replaced with "*"
// (e.g. securityCode "636" becomes "***").
export const maskEversendCardMeta = (meta: unknown) => {
  const mask = (value: unknown) =>
    value == null ? value : "*".repeat(String(value).length);

  const responseMeta = meta as any;

  return responseMeta?.card
    ? {
        ...responseMeta,
        card: {
          ...responseMeta.card,
          securityCode: mask(responseMeta.card.securityCode),
          expiration: mask(responseMeta.card.expiration),
          number: mask(responseMeta.card.number),
        },
      }
    : responseMeta;
};
