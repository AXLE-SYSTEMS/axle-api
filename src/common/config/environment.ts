export const ENVIRONMENT = {
  APP: {
    NAME: Bun.env.NAME,
    PORT: Bun.env.APP_PORT || Bun.env.PORT || 3000,
    ENV: Bun.env.NODE_ENV || "development",
    EMAIL: Bun.env.EMAIL,
    ENCRYPT: Bun.env.ENCRYPT,
    ENCRYPT_IV: Bun.env.ENCRYPT_IV,
    // Admin dashboard base URL, used in invite links. Optional so a missing
    // value only breaks admin invites, not server start.
    ADMIN_URL: Bun.env.ADMIN_URL ?? "",
  },
  PROXY: {
    QUOTA_GUARD_URL: Bun.env.QUOTAGUARDSTATIC_URL,
  },
  REDIS: {
    MAIN: Bun.env.REDIS_URL,
    QUEUE: Bun.env.REDIS_QUEUE_URL,
    CAMPAIGN: Bun.env.REDIS_CAMPAIGN_URL,
  },
  DB: {
    URL: Bun.env.DB_URL,
  },
  CHATWOOT: {
    TOKEN: Bun.env.CHATWOOT_IDENTIFIER_TOKEN,
  },
  JWT: {
    USER: {
      ACCESS_TOKEN_SECRET: Bun.env.JWT_USER_ACCESS_TOKEN_SECRET,
      ACCESS_TOKEN_EXPIRES_IN: Bun.env.JWT_USER_ACCESS_TOKEN_EXPIRES_IN,
      ACCESS_COOKIE_EXPIRES_IN: Bun.env.JWT_USER_ACCESS_COOKIE_EXPIRES_IN,
      ACCESS_TOKEN_NAME: Bun.env.JWT_USER_ACCESS_TOKEN_NAME,
      REFRESH_TOKEN_SECRET: Bun.env.JWT_USER_REFRESH_TOKEN_SECRET,
      REFRESH_TOKEN_EXPIRES_IN: Bun.env.JWT_USER_REFRESH_TOKEN_EXPIRES_IN,
      REFRESH_COOKIE_EXPIRES_IN: Bun.env.JWT_USER_REFRESH_COOKIE_EXPIRES_IN,
      REFRESH_TOKEN_NAME: Bun.env.JWT_USER_REFRESH_TOKEN_NAME,
    },
    MERCHANT: {
      ACCESS_TOKEN_SECRET: Bun.env.JWT_MERCHANT_ACCESS_TOKEN_SECRET,
      ACCESS_TOKEN_EXPIRES_IN: Bun.env.JWT_MERCHANT_ACCESS_TOKEN_EXPIRES_IN,
      ACCESS_COOKIE_EXPIRES_IN: Bun.env.JWT_MERCHANT_ACCESS_COOKIE_EXPIRES_IN,
      ACCESS_TOKEN_NAME: Bun.env.JWT_MERCHANT_ACCESS_TOKEN_NAME,
      REFRESH_TOKEN_SECRET: Bun.env.JWT_MERCHANT_REFRESH_TOKEN_SECRET,
      REFRESH_TOKEN_EXPIRES_IN: Bun.env.JWT_MERCHANT_REFRESH_TOKEN_EXPIRES_IN,
      REFRESH_COOKIE_EXPIRES_IN: Bun.env.JWT_MERCHANT_REFRESH_COOKIE_EXPIRES_IN,
      REFRESH_TOKEN_NAME: Bun.env.JWT_MERCHANT_REFRESH_TOKEN_NAME,
    },
    ADMIN: {
      ACCESS_TOKEN_SECRET: Bun.env.JWT_ADMIN_ACCESS_TOKEN_SECRET,
      ACCESS_TOKEN_EXPIRES_IN: Bun.env.JWT_ADMIN_ACCESS_TOKEN_EXPIRES_IN,
      ACCESS_COOKIE_EXPIRES_IN: Bun.env.JWT_ADMIN_ACCESS_COOKIE_EXPIRES_IN,
      ACCESS_TOKEN_NAME: Bun.env.JWT_ADMIN_ACCESS_TOKEN_NAME,
      REFRESH_TOKEN_SECRET: Bun.env.JWT_ADMIN_REFRESH_TOKEN_SECRET,
      REFRESH_TOKEN_EXPIRES_IN: Bun.env.JWT_ADMIN_REFRESH_TOKEN_EXPIRES_IN,
      REFRESH_COOKIE_EXPIRES_IN: Bun.env.JWT_ADMIN_REFRESH_COOKIE_EXPIRES_IN,
      REFRESH_TOKEN_NAME: Bun.env.JWT_ADMIN_REFRESH_TOKEN_NAME,
    },
  },
  ZEPTO: {
    SERVICE: Bun.env.ZEPTO_SERVICE,
    USERNAME: Bun.env.ZEPTO_USERNAME,
    PASSWORD: Bun.env.ZEPTO_PASSWORD,
  },
  VT_PASS: {
    URL: Bun.env.VT_PASS_URL,
    USERNAME: Bun.env.VT_PASS_USERNAME,
    PASSWORD: Bun.env.VT_PASS_PASSWORD,
  },
  RELOADLY: {
    CLIENT_ID: Bun.env.RELOADLY_CLIENT_ID,
    CLIENT_SECRET: Bun.env.RELOADLY_CLIENT_SECRET,
    URL: Bun.env.RELOADLY_URL,
    AUTH_URL: Bun.env.RELOADLY_AUTH_URL,
  },
  EVERSEND: {
    URL: Bun.env.EVERSEND_URL,
    CLIENT_ID: Bun.env.EVERSEND_CLIENT_ID,
    CLIENT_SECRET: Bun.env.EVERSEND_CLIENT_SECRET,
  },
  GLOESIM: {
    URL: Bun.env.GLOESIM_URL,
    EMAIL: Bun.env.GLOESIM_EMAIL,
    PASSWORD: Bun.env.GLOESIM_PASSWORD,
  },
  SAFEHAVEN: {
    URL: Bun.env.SAFE_HAVEN_URL,
    CLIENT_ASSERTION_TYPE: Bun.env.SAFE_HAVEN_CLIENT_ASSERTION_TYPE,
    CLIENT_ID: Bun.env.SAFE_HAVEN_CLIENT_ID,
    CLIENT_ASSERTION: Bun.env.SAFE_HAVEN_CLIENT_ASSERTION,
    ACCOUNT_NUMBER: Bun.env.SAFE_HAVEN_ACCOUNT_NUMBER,
    ACCOUNT_ID: Bun.env.SAFE_HAVEN_ACCOUNT_ID,
  },
  DOJAH: {
    URL: Bun.env.DOJAH_URL,
    APP_ID: Bun.env.DOJAH_APP_ID,
    SECRET_KEY: Bun.env.DOJAH_SECRET_KEY,
  },
  DIGITAL_OCEAN: {
    SPACES_KEYID: Bun.env.DOS_SPACES_KEYID,
    SPACES_SECRET: Bun.env.DOS_SPACES_SECRET,
    BUCKET_NAME: Bun.env.DOS_BUCKET_NAME,
    SPACE_LINK: Bun.env.DOS_SPACE_LINK,
  },
  BLAAC: {
    URL: Bun.env.BLAAC_URL,
    CLIENT_ID: Bun.env.BLAAC_CLIENT_ID,
    CLIENT_SECRET: Bun.env.BLAAC_CLIENT_SECRET,
  },
  QUIDAX: {
    URL: Bun.env.QUIDAX_URL,
    API_KEY: Bun.env.QUIDAX_API_KEY,
    MAIN_ACCOUNT_ID: Bun.env.QUIDAX_MAIN_ACCOUNT_ID,
  },
  VITALSWAP: {
    BASE_URL: Bun.env.VITALSWAP_BASE_URL,
    BUSINESS_USER_ID: Bun.env.VITALSWAP_BUSINESS_USER_ID,
    API_KEY: Bun.env.VITALSWAP_API_KEY,
  },
  SUDO: {
    BASE_URL: Bun.env.SUDO_BASE_URL,
    VAULT_URL: Bun.env.SUDO_VAULT_URL,
    API_KEY: Bun.env.SUDO_API_KEY,
    DEBIT_ACCOUNT_ID: Bun.env.SUDO_DEBIT_ACCOUNT_ID,
    FUNDING_SOURCE_ID: Bun.env.SUDO_FUNDING_SOURCE_ID,
  },
};

(() => {
  // recursively Check if all required environment variables are set
  for (const key in ENVIRONMENT) {
    if (typeof ENVIRONMENT[key as keyof typeof ENVIRONMENT] === "object") {
      checkObject(ENVIRONMENT[key as keyof typeof ENVIRONMENT], key);
    } else {
      if (ENVIRONMENT[key as keyof typeof ENVIRONMENT] === undefined) {
        throw new Error(`Environment variable ${key} is not set`);
      }
    }
  }

  function checkObject(obj: any, parentKey = "") {
    for (const key in obj) {
      const fullKey = parentKey ? `${parentKey} > ${key}` : key;

      if (typeof obj[key] === "object" && obj[key] !== null) {
        checkObject(obj[key], fullKey);
      } else if (obj[key] === undefined) {
        throw new Error(`Environment variable '${fullKey}' is not set`);
      }
    }
  }
})();
