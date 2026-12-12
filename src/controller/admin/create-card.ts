import {
  AccountStatusEnum,
  ActivityEnum,
  adminCreateCardSchema,
  AppError,
  cardCreationProperties,
  cardServiceCheck,
  cardVendorByVariant,
  chargeUser,
  ENVIRONMENT,
  FiatCurrencyEnum,
  generateRequestID,
  HttpMethod,
  logger,
  PurposeEnum,
  quickMessageTemplate,
  refundUser,
  sendResponse,
  StatusEnum,
  TxnDesc,
  validateRequestPayload,
  VendorEnum,
  type ITransactionPayload,
} from "@/common";
import { catchAsync } from "@/middleware";
import { AuditLog, Card, Transaction, User } from "@/model";
import { eversendCreateCard } from "@/provider";
import { createJob } from "@/queue";
import { ensureEversendCardUser, maskEversendCardMeta } from "../card/helper";

// An admin issues a dollar card for a user. With `charge`, the user's NGN
// wallet pays exactly what the customer flow would (card amount + creation
// fee at the card rate). Without it, the company funds the card.
export const adminCreateCard = catchAsync(async (req, res) => {
  const payload = await validateRequestPayload(req.body, adminCreateCardSchema);
  const { userId, charge, amount, currency, cardBrand, name, variant } =
    payload;

  const admin = req.admin!;

  const user = await User.findById(userId).select("+isDeleted");

  if (!user) {
    throw new AppError("User not found", 404);
  }

  if (user.isDeleted) {
    throw new AppError("This account has been deactivated");
  }

  if (user.status === AccountStatusEnum.SUSPENDED) {
    throw new AppError("This account is suspended");
  }

  if (!user.kyc?.bvn?.completed) {
    throw new AppError("User BVN verification is incomplete");
  }

  if (!user.kyc?.address?.completed) {
    throw new AppError("User address verification is incomplete");
  }

  // Only Eversend issues dollar cards today
  const vendor = cardVendorByVariant(variant);
  if (vendor !== VendorEnum.EVERSEND) {
    throw new AppError("This card variant is not available");
  }

  const checkService = await cardServiceCheck(
    currency,
    cardBrand,
    "create",
    variant,
  );

  if (!checkService) throw new AppError("Service not available");

  const { rate, convertedAmount, baseAmount } = cardCreationProperties(
    amount,
    checkService,
  );

  const chargeCurrency = FiatCurrencyEnum.NGN;

  if (charge) {
    const wallet = user.wallet.fiat[chargeCurrency];

    if (!wallet || wallet.balance < convertedAmount) {
      throw new AppError(
        `The user's NGN wallet can't cover this card (₦${convertedAmount.toFixed(2)} needed)`,
      );
    }
  }

  await ensureEversendCardUser(user);

  // Atomic debit; the balance condition in chargeUser is the source of truth.
  // No axle coins: this purchase wasn't made by the user.
  const balance = charge
    ? ((
        await chargeUser({ user, amount: convertedAmount, currency: chargeCurrency })
      ).wallet.fiat[chargeCurrency]?.balance ?? 0)
    : 0;

  const reference = generateRequestID();

  const txnPayload: ITransactionPayload = {
    user: user._id as unknown as string,
    reference,
    amount: convertedAmount,
    activity: ActivityEnum.DEBIT,
    sourceCurrency: chargeCurrency,
    destinationCurrency: currency,
    exchangeRate: rate,
    description: TxnDesc.dollarCardCreation,
    provider: vendor,
    purpose: PurposeEnum.CARDS,
    status: StatusEnum.PROCESSING,
    settlement: 0,
    requestPayload: payload,
    initialBalance: balance + convertedAmount,
    finalBalance: balance + convertedAmount,
    view: {
      reference,
      rate,
      creationFee: checkService.creationFee,
      currency,
      cardBrand,
      name,
      amount,
      creationFeeInNaira: checkService.creationFee * rate,
      amountInNaira: amount * rate,
      totalInNaira: convertedAmount,
    },
    meta: { ...req.meta, createdByAdmin: String(admin._id) },
  };

  const response = await eversendCreateCard({
    title: name,
    amount: String(amount),
    userId: user.identifier!.eversend!,
    currency,
    brand: cardBrand.toLowerCase(),
    isNonSubscription: true,
  });

  if (response.error || !response.data) {
    if (charge) {
      await Transaction.create({
        ...txnPayload,
        status: StatusEnum.FAILED,
        responsePayload: response ?? {},
        finalBalance: balance,
      });

      await refundUser({ user, amount: convertedAmount, currency: chargeCurrency });
    }

    throw new AppError("Card creation failed. Try again!");
  }

  const card = await Card.create({
    ...response.data,
    currency,
    user: user._id,
    customName: name,
    variant,
    provider: vendor,
  }).catch((e) => {
    logger.error(`Admin card creation was not saved: ${e.message}`);
  });

  if (charge) {
    await Transaction.create({
      ...txnPayload,
      status: StatusEnum.SUCCESS,
      settlement: convertedAmount - baseAmount,
      responsePayload: maskEversendCardMeta(response.meta),
      finalBalance: balance,
      view: {
        ...txnPayload.view,
        cardBrand: card?.cardBrand,
        cardName: card?.cardName,
        lastFourDigit: card?.lastFour,
      },
      meta: { ...txnPayload.meta, cardId: card?._id },
    }).catch((e) => {
      logger.error(`Admin card creation transaction was not saved: ${e.message}`);
    });
  }

  if (!user.hasCard) {
    await User.findByIdAndUpdate(user._id, { $set: { hasCard: true } });
  }

  await AuditLog.create({
    admin: admin._id,
    user: user._id,
    action: HttpMethod.POST,
    resourceType: "Card",
    description: `Admin ${admin.email} created a $${amount} ${cardBrand} card for ${user.email}${
      charge
        ? ` and charged their NGN wallet ₦${convertedAmount.toFixed(2)}`
        : " at the company's expense"
    }`,
    url: req.originalUrl,
    requestPayload: payload,
    responsePayload: { cardId: card?._id, lastFour: card?.lastFour },
  });

  createJob({
    type: "SEND_EMAIL",
    to: user.email,
    subject: `${ENVIRONMENT.APP.NAME} - New Card Created`,
    template: quickMessageTemplate({
      name: user.firstName,
      message:
        "Your new virtual dollar card has been created and is ready to use.",
    }),
  });

  return sendResponse(res, 200, "Card creation successful", {
    cardId: card?._id,
    cardName: card?.cardName,
    lastFour: card?.lastFour,
  });
});
