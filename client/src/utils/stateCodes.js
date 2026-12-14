import { STATE_CODES } from './constants.js';

// Every state code an agent can pick, A to Z. Built from STATE_CODES so it
// can't drift from the server's list (state_abbrev_map): New York is left
// out of both on purpose, as GSQ doesn't sell NY.
export const STATE_CODE_LIST = [...new Set(Object.values(STATE_CODES))].sort();

const KNOWN = new Set(STATE_CODE_LIST);

// A saved states list as codes the server accepts: full names and lowercase
// codes become codes (older agents/{email}.states may hold either), and
// anything else, NY included, is dropped.
export const toStateCodes = (values) =>
  Array.isArray(values)
    ? [
        ...new Set(
          values
            .filter((value) => typeof value === 'string')
            .map((value) => STATE_CODES[value.trim()] ?? value.trim().toUpperCase())
            .filter((code) => KNOWN.has(code)),
        ),
      ]
    : [];
