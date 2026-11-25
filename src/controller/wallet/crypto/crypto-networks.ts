import { sendResponse } from "@/common";
import { catchAsync } from "@/middleware";

// Networks a user can deposit to / withdraw on, per currency. The `network`
// ids are the ones Quidax expects.
export const cryptoNetworks = {
  usdc: [
    { network: "erc20", name: "Ethereum (ERC20)" },
    { network: "sol", name: "Solana" },
    { network: "polygon", name: "Polygon" },
    { network: "bep20", name: "BNB Smart Chain (BEP20)" },
    { network: "trc20", name: "TRON (TRC20)" },
    { network: "base", name: "Base" },
    { network: "arbitrum", name: "Arbitrum" },
    { network: "lisk", name: "Lisk" },
  ],
  usdt: [
    { network: "bep20", name: "BNB Smart Chain (BEP20)" },
    { network: "polygon", name: "Polygon" },
    { network: "trc20", name: "TRON (TRC20)" },
    { network: "erc20", name: "Ethereum (ERC20)" },
    { network: "solana", name: "Solana" },
    { network: "ton", name: "TON Network" },
    { network: "celo", name: "Celo" },
    { network: "optimism", name: "Optimism" },
    { network: "arbitrum", name: "Arbitrum" },
    { network: "lisk", name: "Lisk" },
  ],
};

export const getCryptoNetworks = catchAsync(async (_req, res) => {
  return sendResponse(res, 200, "Crypto networks fetched", cryptoNetworks);
});
