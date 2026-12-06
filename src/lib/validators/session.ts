import * as v from "valibot";
import { ID_FIELD } from "./shared.js";

export const REVOKE_SESSION_SCHEMA = v.object({ id: ID_FIELD });
