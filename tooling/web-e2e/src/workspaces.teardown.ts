import { existsSync } from "node:fs";

import { setAccountModel } from "./helpers/account-model";
import { FOUNDER_STORAGE_STATE } from "./helpers/founder";
import { test as teardown } from "./helpers/test";

teardown("restore the Individuals account model", async () => {
  // Nothing to restore when the founder setup (and so the flip) never ran.
  teardown.skip(!existsSync(FOUNDER_STORAGE_STATE), "no founder session");
  await setAccountModel("consumer");
});
