// Small JSON Schema builders shared by the kind modules (app/kinds/*.js). Plain data, no DOM.
export const ID = { $ref: 'defs.json#/$defs/Id' };
export const DATE = { $ref: 'defs.json#/$defs/Date' };
export const str = { type: 'string', minLength: 1 };
export const strs = (extra = {}) => ({ type: 'array', items: str, ...extra });
export const ids = (extra = {}) => ({ type: 'array', items: ID, ...extra });
export const int = (minimum, maximum) => ({ type: 'integer', ...(minimum != null ? { minimum } : {}), ...(maximum != null ? { maximum } : {}) });
export const obj = (properties, required = Object.keys(properties), extra = {}) => ({ type: 'object', properties, required, additionalProperties: false, ...extra });
export const def = (name) => ({ $ref: `#/$defs/${name}` });
export const list = (name, extra = {}) => ({ type: 'array', items: def(name), ...extra });
