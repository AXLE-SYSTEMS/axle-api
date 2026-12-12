import {
  AppError,
  cardIdSchema,
  sendResponse,
  validateRequestPayload,
  VendorEnum,
} from "@/common";
import { catchAsync } from "@/middleware";
import { Card } from "@/model";
import { eversendGetCard } from "@/provider";

// Compares the provider's live card balance with the balance axle has stored.
// `cardId` is the provider's card id (externalCardId), as in Figur.
export const cardBalance = catchAsync(async (req, res) => {
  const { cardId } = await validateRequestPayload(req.params, cardIdSchema);

  const card = await Card.findOne({ externalCardId: cardId }).select(
    "+provider",
  );

  if (!card) {
    throw new AppError("Card not found", 404);
  }

  // Sudo (NGN) cards spend straight from the user's NGN wallet
  if (card.provider !== VendorEnum.EVERSEND) {
    throw new AppError(
      "Naira cards have no balance of their own. They spend from the user's NGN wallet.",
    );
  }

  const liveCard = await eversendGetCard(card.externalCardId);

  if (liveCard.error || !liveCard.data) {
    throw new AppError(
      "Card balance failed to load. Refresh and let's try again.",
    );
  }

  return sendResponse(res, 200, null, {
    // Eversend returns the remaining balance on `amount`
    availableBalance: Number(liveCard.data.amount) || 0,
    axleBalance: card.balance,
  });
});
