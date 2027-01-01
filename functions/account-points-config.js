"use strict";

function createAccountPointsGate({ HttpsError, env = process.env } = {}) {
  if (typeof HttpsError !== "function") throw new TypeError("Missing trusted HTTPS error constructor.");
  if (!env || typeof env !== "object") throw new TypeError("Missing account-points environment.");

  return function requireAccountPointActions() {
    if (env.FUNCTIONS_EMULATOR === "true") return true;
    if (env.GN_ENABLE_ACCOUNT_POINT_ACTIONS !== "true") {
      throw new HttpsError("failed-precondition", "GamingNest account points are disabled in this environment.");
    }
    if (env.GN_REQUIRE_APP_CHECK !== "true") {
      throw new HttpsError("failed-precondition", "GamingNest account points require App Check in this environment.");
    }
    return true;
  };
}

module.exports = { createAccountPointsGate };
