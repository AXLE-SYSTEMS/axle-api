import jwt from "jsonwebtoken";
import path from "node:path";

const PRIVATE_KEY_PATH = path.join(process.cwd(), "keys", "privatekey.pem");

console.log("PRIVATE_KEY_PATH", PRIVATE_KEY_PATH);

const SAFEHAVEN_ASSERTION_PAYLOAD = {
  iss: "https://useaxle.co",
  sub: "9bcba4f77f9a770b096520832f71db08",
  aud: "https://api.safehavenmfb.com",
  iat: 1796668329,
  exp: 2553612058,
};

// Signs the Safe Haven client assertion (RS256 JWT) with our private key.
// https://safehavenmfb.readme.io/reference/signing-your-client-assertion
export const generateSafehavenAssertion = async (): Promise<string> => {
  const privateKey = await Bun.file(PRIVATE_KEY_PATH).text();

  console.log(SAFEHAVEN_ASSERTION_PAYLOAD, privateKey, {
    algorithm: "RS256",
    header: { alg: "RS256", typ: "JWT" },
    // The key registered with Safe Haven is 1024-bit; jsonwebtoken rejects <2048 by default.
    // allowInsecureKeySizes: true,
  });

  return jwt.sign(SAFEHAVEN_ASSERTION_PAYLOAD, privateKey, {
    algorithm: "RS256",
    header: { alg: "RS256", typ: "JWT" },
    // The key registered with Safe Haven is 1024-bit; jsonwebtoken rejects <2048 by default.
    // allowInsecureKeySizes: true,
  });
};
